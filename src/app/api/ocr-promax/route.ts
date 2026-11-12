import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

export const maxDuration = 120; // Permite até 120s no Vercel (evita encerramento abrupto em conexões lentas ou folhas múltiplas)
export const dynamic = 'force-dynamic';

const OcrRequestSchema = z.object({
  imagensBase64: z.array(z.string().min(10)).min(1).max(10),
});

export async function POST(req: NextRequest) {
  try {
    // 1. Validação do PIN de Acesso (AppSec)
    const pinServidor = process.env.APP_ACCESS_PIN;
    if (pinServidor) {
      const pinCliente = req.headers.get('x-app-pin');
      if (pinCliente !== pinServidor) {
        return NextResponse.json(
          { erro: 'PIN de acesso inválido ou não fornecido.' },
          { status: 401 }
        );
      }
    }

    // 2. Verificação da Chave do Gemini
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          erro: 'GEMINI_API_KEY não configurada no servidor. Utilize o preenchimento manual expresso.',
        },
        { status: 503 }
      );
    }

    // 3. Validação do Payload
    const body = await req.json();
    const parseResult = OcrRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { erro: 'Payload inválido. Envie ao menos uma imagem em Base64.' },
        { status: 400 }
      );
    }

    const { imagensBase64 } = parseResult.data;

    // 4. Inicializa o cliente Gemini
    const ai = new GoogleGenAI({ apiKey });

    // Prepara as imagens para envio multimodal garantindo extração pura do Base64 e MIME type correto
    const inlineParts = imagensBase64.map(base64Raw => {
      let mimeType = 'image/jpeg';
      const match = base64Raw.match(/^data:(image\/[a-zA-Z0-9.+_-]+);base64,/i);
      if (match && match[1]) {
        mimeType = match[1].toLowerCase();
      }
      const commaIndex = base64Raw.indexOf(',');
      const cleanBase64 = commaIndex !== -1 ? base64Raw.slice(commaIndex + 1).trim() : base64Raw.trim();
      return {
        inlineData: {
          mimeType,
          data: cleanBase64,
        },
      };
    });

    const systemPrompt = `Você é um perito em digitalização e auditoria de documentos logísticos da Ambev / Fadel Transportes (sistema Promax Web - CD Natal).
Sua missão é ler com precisão absoluta as folhas fotografadas de um mesmo mapa (Relação de Entregas e/ou Mapa de Separação de Paletes, que podem conter Folha 1, Folha 2, Folha 3, etc.) e extrair os dados consolidados em JSON estrito.

REGRAS DE LEITURA PARA MÚLTIPLAS FOLHAS:
1. Extraia o número do Mapa (ex: "76466", "76467") que se repete no topo de todas as folhas do mesmo lote. Se ilegível ou ausente na imagem, retorne string vazia "".
2. Extraia a Placa do Veículo e a Data da Operação (formate como AAAA-MM-DD se possível).
3. Na tabela de entregas, CONSOLIDE todos os clientes listados em TODAS as folhas fotografadas:
   - Se um cliente aparecer em mais de uma folha, unifique somando os pesos.
   - codigoCliente: código numérico do ponto de venda (ex: "8834", "4006", "69008", "78447").
   - nomeCliente: razão social ou nome fantasia do estabelecimento (se não houver, use "Ponto de Venda").
   - endereco: logradouro e número (ex: "Rua do Céu, 25", "Av. Baía dos Golfinhos, 744"). Se não legível, use "".
   - bairro: bairro impresso na folha (ex: "PIPA", "CENTRO", "PRAIA DA PIPA", "TIBAU DO SUL"). Se não legível, use "PIPA".
   - pesoKg: peso total das mercadorias daquele cliente em kg, se legível.
   - temRetornavel: true se houver qualquer item retornável (600ml, 1L, Litrão, Garrafeira, Engradado, Retornável, CX RET, Vasilhame), false se for exclusivamente descartável (lata, pet, one way).
4. Ignore cabeçalhos repetidos e totalizadores parciais como se fossem clientes.
5. Retorne obrigatoriamente um objeto JSON com as propriedades 'numeroMapa' e a lista 'entregas'.`;

    const promptText = 'Analise as imagens da folha Promax anexa e extraia todos os dados de entregas conforme as instruções em formato JSON.';

    // Invoca Gemini Vision priorizando gemini-2.0-flash (ultra-rápido, ~2 a 4s) com fallback para 1.5-flash e 3.8-flash
    const modelCandidates = [
      'gemini-2.0-flash',
      'gemini-1.5-flash',
      'gemini-3.8-flash',
    ];

    let response: any = null;
    let ultimoErro: any = null;

    for (const modelName of modelCandidates) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [...inlineParts, { text: promptText }],
            },
          ],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
          },
        });

        if (response && response.text) {
          break;
        }
      } catch (err: any) {
        ultimoErro = err;
        console.warn(`[OCR Promax] Falha no modelo ${modelName}, tentando alternativo...`, err?.message || err);
      }
    }

    if (!response || !response.text) {
      throw ultimoErro || new Error('Não foi possível obter resposta dos modelos de visão Gemini.');
    }

    // Decodifica JSON de forma limpa e resiliente contra fences de markdown
    const textoCru = response.text.trim();
    let limpo = textoCru.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const inicioObj = limpo.indexOf('{');
    const fimObj = limpo.lastIndexOf('}');
    if (inicioObj !== -1 && fimObj !== -1 && fimObj > inicioObj) {
      limpo = limpo.substring(inicioObj, fimObj + 1);
    }
    const jsonExtraido = JSON.parse(limpo);

    return NextResponse.json({
      sucesso: true,
      dados: jsonExtraido,
    });
  } catch (erro: any) {
    console.error('[API OCR Promax] Erro no processamento:', erro);
    let mensagemAmigavel = erro?.message || 'Falha na leitura inteligente da folha Promax.';
    try {
      if (typeof mensagemAmigavel === 'string' && mensagemAmigavel.trim().startsWith('{')) {
        const parsed = JSON.parse(mensagemAmigavel);
        if (parsed?.error?.message) {
          mensagemAmigavel = parsed.error.message;
        }
      }
    } catch {
      // Mantém mensagem original
    }

    return NextResponse.json(
      {
        erro: mensagemAmigavel,
      },
      { status: 500 }
    );
  }
}
