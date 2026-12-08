import { GoogleGenAI } from '@google/genai';

export interface ImageInputBase64 {
  mimeType: string;
  cleanBase64: string;
}

export function parseBase64Images(imagensBase64: string[]): ImageInputBase64[] {
  return imagensBase64.map(base64Raw => {
    let mimeType = 'image/jpeg';
    const match = base64Raw.match(/^data:(image\/[a-zA-Z0-9.+_-]+);base64,/i);
    if (match && match[1]) {
      mimeType = match[1].toLowerCase();
    }
    const commaIndex = base64Raw.indexOf(',');
    const cleanBase64 = commaIndex !== -1 ? base64Raw.slice(commaIndex + 1).trim() : base64Raw.trim();
    return {
      mimeType,
      cleanBase64,
    };
  });
}

export function extractJsonFromText(rawText: string): any {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Nenhum texto retornado pelo modelo Gemini.');
  }

  let limpo = rawText.trim();
  // Remove markdown fences
  limpo = limpo.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // Localiza o bloco JSON mais externo ({...} ou [...])
  const primeiroObj = limpo.indexOf('{');
  const primeiroArr = limpo.indexOf('[');

  let inicio = -1;
  let fim = -1;

  if (primeiroObj !== -1 && (primeiroArr === -1 || primeiroObj < primeiroArr)) {
    inicio = primeiroObj;
    fim = limpo.lastIndexOf('}');
  } else if (primeiroArr !== -1) {
    inicio = primeiroArr;
    fim = limpo.lastIndexOf(']');
  }

  if (inicio !== -1 && fim !== -1 && fim > inicio) {
    limpo = limpo.substring(inicio, fim + 1);
  }

  try {
    return JSON.parse(limpo);
  } catch (errJson) {
    try {
      const sanitized = limpo.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
      return JSON.parse(sanitized);
    } catch {
      throw new Error(`Falha ao decodificar JSON do Gemini: ${(errJson as Error)?.message}`);
    }
  }
}

/**
 * Executa OCR multimodal com foco em MÁXIMA VELOCIDADE e BAIXA LATÊNCIA:
 * 1. Prioridade Absoluta: models.generateContent com 'gemini-3.5-flash-lite' (tempo de resposta: ~2 a 4 segundos).
 *    Configura thinkingLevel: 'minimal' para desligar o raciocínio estendido pesado.
 * 2. Fallback: models.generateContent com 'gemini-3.8-flash'.
 * 3. Fallback de Segurança: Interactions API com 'gemini-3.5-flash-lite'.
 */
export async function runGeminiMultimodalOcr({
  apiKey,
  systemPrompt,
  promptText,
  imagensBase64,
  modelosPrioritarios = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  timeoutMs = 28000,
}: {
  apiKey: string;
  systemPrompt: string;
  promptText: string;
  imagensBase64: string[];
  modelosPrioritarios?: string[];
  timeoutMs?: number;
}): Promise<any> {
  const ai = new GoogleGenAI({ apiKey });
  const parsedImages = parseBase64Images(imagensBase64);

  const inlineParts = parsedImages.map(img => ({
    inlineData: {
      mimeType: img.mimeType,
      data: img.cleanBase64,
    },
  }));

  let ultimoErro: any = null;

  // 1ª ESTRATÉGIA: models.generateContent na ordem configurada
  for (const modelo of modelosPrioritarios) {
    // Tentativa A: com thinkingLevel minimal (desliga o thinking demorado para OCR instantâneo)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      const response = await ai.models.generateContent({
        model: modelo,
        contents: [
          {
            role: 'user',
            parts: [...inlineParts, { text: promptText }],
          },
        ],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          temperature: 0.1,
          thinkingConfig: { thinkingLevel: 'minimal' as any },
          abortSignal: controller.signal,
        },
      });

      clearTimeout(timeoutId);

      const text = response?.text;
      if (text) {
        return extractJsonFromText(text);
      }
    } catch (err: any) {
      console.warn(`[Gemini OCR Rápido] Falha no modelo ${modelo} (com minimal thinking):`, err?.message || err);
      ultimoErro = err;

      // Se foi erro de parâmetro no thinkingConfig, tenta sem ele rapidamente
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

        const responseSemThinking = await ai.models.generateContent({
          model: modelo,
          contents: [
            {
              role: 'user',
              parts: [...inlineParts, { text: promptText }],
            },
          ],
          config: {
            systemInstruction: systemPrompt,
            responseMimeType: 'application/json',
            temperature: 0.1,
            abortSignal: controller.signal,
          },
        });

        clearTimeout(timeoutId);

        const text = responseSemThinking?.text;
        if (text) {
          return extractJsonFromText(text);
        }
      } catch (errSem: any) {
        console.warn(`[Gemini OCR Rápido] Falha no modelo ${modelo} (sem thinking):`, errSem?.message || errSem);
        ultimoErro = errSem;
      }
    }
  }

  // 2ª ESTRATÉGIA (FALLBACK): Interactions API (se models.generateContent falhar)
  for (const modelo of modelosPrioritarios) {
    try {
      const inputItems: any[] = [
        ...parsedImages.map(img => ({
          type: 'image' as const,
          data: img.cleanBase64,
          mime_type: img.mimeType,
        })),
        {
          type: 'text' as const,
          text: promptText,
        },
      ];

      const interaction = await ai.interactions.create({
        model: modelo,
        system_instruction: systemPrompt,
        input: inputItems,
        response_format: [{ type: 'text', mime_type: 'application/json' }],
      });

      const outputText = interaction?.output_text;
      if (outputText) {
        return extractJsonFromText(outputText);
      }
    } catch (errInter: any) {
      console.warn(`[Gemini OCR] Interactions API fallback falhou para modelo ${modelo}:`, errInter?.message || errInter);
      ultimoErro = errInter;
    }
  }

  // Formata erro amigável caso tudo falhe
  let msgFinal = ultimoErro?.message || 'Falha ao processar imagens com a IA do Gemini.';
  try {
    if (typeof msgFinal === 'string' && msgFinal.trim().startsWith('{')) {
      const parsed = JSON.parse(msgFinal);
      if (parsed?.error?.message) {
        msgFinal = parsed.error.message;
      }
    }
  } catch {}

  throw new Error(msgFinal);
}
