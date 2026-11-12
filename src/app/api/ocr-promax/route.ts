import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

export const maxDuration = 60; // Permite até 60s no Vercel (evita encerramento abrupto em conexões lentas ou folhas múltiplas)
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

    // Prepara as imagens para envio multimodal
    const inlineParts = imagensBase64.map(base64Raw => {
      // Remove prefixo data:image/... se presente
      const cleanBase64 = base64Raw.replace(/^data:image\/[a-zA-Z]+;base64,/, '');
      return {
        inlineData: {
          mimeType: 'image/jpeg',
          data: cleanBase64,
        },
      };
    });

    const systemPrompt = `Você é um perito em digitalização e auditoria de documentos logísticos da Ambev / Fadel Transportes (sistema Promax Web - CD Natal).
Sua missão é ler com precisão absoluta as folhas fotografadas de um mesmo mapa (Relação de Entregas e/ou Mapa de Separação de Paletes, que podem conter Folha 1, Folha 2, Folha 3, etc.) e extrair os dados consolidados em JSON estrito.

REGRAS DE LEITURA PARA MÚLTIPLAS FOLHAS:
1. Extraia o número do Mapa (ex: "76466", "76467") que se repete no topo de todas as folhas do mesmo lote.
2. Extraia a Placa do Veículo e a Data da Operação (formate como AAAA-MM-DD se possível).
3. Na tabela de entregas, CONSOLIDE todos os clientes listados em TODAS as folhas fotografadas:
   - Se um cliente aparecer em mais de uma folha, unifique somando os pesos.
   - codigoCliente: código numérico do ponto de venda (ex: "8834", "4006", "69008", "78447").
   - nomeCliente: razão social ou nome fantasia do estabelecimento.
   - endereco: logradouro e número (ex: "Rua do Céu, 25", "Av. Baía dos Golfinhos, 744").
   - bairro: bairro impresso na folha (ex: "PIPA", "CENTRO", "PRAIA DA PIPA", "TIBAU DO SUL").
   - pesoKg: peso total das mercadorias daquele cliente em kg, se legível.
   - temRetornavel: true se houver qualquer item retornável (600ml, 1L, Litrão, Garrafeira, Engradado, Retornável, CX RET, Vasilhame), false se for exclusivamente descartável (lata, pet, one way).
4. Ignore cabeçalhos repetidos e totalizadores parciais como se fossem clientes.`;

    const promptText = 'Analise a imagem da folha Promax anexa e extraia todos os dados de entregas conforme as regras.';

    // Invoca Gemini Vision priorizando modelos rápidos com latência ultra-baixa e Structured Outputs JSON
    const modelCandidates = [
      'gemini-2.5-flash',
      'gemini-2.0-flash',
      'gemini-2.5-flash-lite',
      'gemini-1.5-flash',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ];

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        numeroMapa: { type: Type.STRING },
        placaVeiculo: { type: Type.STRING },
        dataFolha: { type: Type.STRING },
        pesoTotalFolhaKg: { type: Type.NUMBER },
        entregas: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              codigoCliente: { type: Type.STRING },
              nomeCliente: { type: Type.STRING },
              endereco: { type: Type.STRING },
              bairro: { type: Type.STRING },
              pesoKg: { type: Type.NUMBER },
              temRetornavel: { type: Type.BOOLEAN },
            },
            required: ['codigoCliente', 'nomeCliente', 'endereco', 'bairro', 'temRetornavel'],
          },
        },
      },
      required: ['numeroMapa', 'entregas'],
    };

    let response: any = null;
    let ultimoErro: any = null;

    for (const modelName of modelCandidates) {
      try {
        // Tenta desativar thinkingBudget (0 = desativa raciocínio longo desnecessário no OCR, respondendo na hora)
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
              responseSchema,
              thinkingConfig: { thinkingBudget: 0 },
            },
          });
        } catch (errThinking) {
          // Se o modelo não aceitar thinkingConfig (ex: 1.5-flash ou 2.0-flash), tenta sem o parâmetro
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
              responseSchema,
            },
          });
        }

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

    const textoResposta = response.text.trim();
    const jsonExtraido = JSON.parse(textoResposta);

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
