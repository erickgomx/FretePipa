import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

export const maxDuration = 60; // Permite até 60s no Vercel para planilhas e relatórios extensos
export const dynamic = 'force-dynamic';

const ConferenciaFadelRequestSchema = z.object({
  imagensBase64: z.array(z.string().min(10)).min(1).max(5),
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
          erro: 'GEMINI_API_KEY não configurada no servidor. Utilize a conferência manual.',
        },
        { status: 503 }
      );
    }

    // 3. Validação do Payload
    const body = await req.json();
    const parseResult = ConferenciaFadelRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { erro: 'Payload inválido. Envie ao menos uma imagem em Base64 da planilha Fadel.' },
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

    const systemPrompt = `Você é um auditor financeiro e perito em conferência de fretes da Fadel Transportes / Ambev (operação de transbordo Praia da Pipa).
Sua missão é ler com precisão absoluta a foto, foto de tela de computador ou captura de WhatsApp da PLANILHA DE CONTROLE DE VIAGENS / FECHAMENTO quinzenal enviada pela Fadel e extrair a lista de mapas e viagens lançadas.

REGRAS DE EXTRAÇÃO:
1. Para cada linha de mapa listada na planilha:
   - numeroMapa: número do mapa ou remessa (ex: "76466", "76467", "76210", etc.). Remova pontuações desnecessárias.
   - quantidadeViagens: número de viagens apuradas/lançadas pela Fadel para aquele mapa (ex: 8, 6, 5, 4, 3, etc.).
   - data: data do mapa/viagem se visível (ex: "2026-11-06", "06/11", etc.).
   - motorista: nome do motorista associado ao mapa, se visível (ex: "DIOGO", "PAULO").
   - valorTotalCentavos: valor em centavos se discriminado na linha (ex: R$ 420,00 -> 42000; R$ 315,00 -> 31500).
2. Se houver total geral no cabeçalho ou rodapé, extraia em totalViagensGeral.
3. Ignore linhas que não sejam de mapas de entrega (cabeçalhos de colunas, assinaturas, legendas).
4. Retorne obrigatoriamente um JSON correspondente ao esquema fornecido.`;

    const promptText = 'Analise a imagem da planilha/fechamento da Fadel e extraia todos os mapas com as respectivas viagens lançadas em formato JSON.';

    // Invoca Gemini Vision priorizando modelos rápidos, estáveis e de baixa latência
    const modelCandidates = [
      'gemini-2.0-flash',
      'gemini-1.5-flash',
      'gemini-2.5-flash',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-2.5-flash-lite',
    ];

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        tituloPlanilha: { type: Type.STRING },
        totalViagensGeral: { type: Type.NUMBER },
        valorTotalGeralCentavos: { type: Type.NUMBER },
        linhas: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              numeroMapa: { type: Type.STRING },
              quantidadeViagens: { type: Type.NUMBER },
              data: { type: Type.STRING },
              motorista: { type: Type.STRING },
              valorTotalCentavos: { type: Type.NUMBER },
            },
            required: ['numeroMapa', 'quantidadeViagens'],
          },
        },
      },
      required: ['linhas'],
    };

    let response: any = null;
    let ultimoErro: any = null;

    for (const modelName of modelCandidates) {
      try {
        // Tentativa 1: Structured outputs com thinkingBudget: 0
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
        } catch {
          // Tentativa 2: Sem thinkingConfig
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
              },
            });
          } catch {
            // Tentativa 3: JSON simples sem schema estrito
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
          }
        }

        if (response && response.text) {
          break;
        }
      } catch (err: any) {
        ultimoErro = err;
        console.warn(`[OCR Conferencia Fadel] Falha no modelo ${modelName}, tentando alternativo...`, err?.message || err);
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
    console.error('[API OCR Conferencia Fadel] Erro:', erro);
    let mensagemAmigavel = erro?.message || 'Falha na leitura inteligente da planilha Fadel.';
    try {
      if (typeof mensagemAmigavel === 'string' && mensagemAmigavel.trim().startsWith('{')) {
        const parsed = JSON.parse(mensagemAmigavel);
        if (parsed?.error?.message) {
          mensagemAmigavel = parsed.error.message;
        }
      }
    } catch {}

    return NextResponse.json(
      {
        sucesso: false,
        erro: mensagemAmigavel,
      },
      { status: 500 }
    );
  }
}
