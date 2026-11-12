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
    // Tenta uma limpeza adicional contra quebras e caracteres de controle
    try {
      const sanitized = limpo.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
      return JSON.parse(sanitized);
    } catch {
      throw new Error(`Falha ao decodificar resposta JSON do Gemini: ${(errJson as Error)?.message}`);
    }
  }
}

/**
 * Executa OCR multimodal com alta resiliência e fail-safe:
 * 1. Tenta Interactions API com gemini-3.8-flash (recomendação oficial do Google).
 * 2. Tenta Interactions API com gemini-3.5-flash-lite (ultra-rápido).
 * 3. Fallback: Tenta models.generateContent com gemini-3.8-flash.
 * 4. Fallback: Tenta models.generateContent com gemini-3.5-flash-lite.
 * NUNCA utiliza modelos legados/deprecados (gemini-2.0-*, gemini-2.5-*, gemini-1.5-*).
 */
export async function runGeminiMultimodalOcr({
  apiKey,
  systemPrompt,
  promptText,
  imagensBase64,
}: {
  apiKey: string;
  systemPrompt: string;
  promptText: string;
  imagensBase64: string[];
}): Promise<any> {
  const ai = new GoogleGenAI({ apiKey });
  const parsedImages = parseBase64Images(imagensBase64);

  // Modelos suportados oficialmente pela API ativa
  const modelosAtivos = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

  let ultimoErro: any = null;

  // 1ª Estratégia: Interactions API (recomendada oficialmente pelo Google)
  for (const modelo of modelosAtivos) {
    try {
      // Monta input estruturado do Interactions API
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
    } catch (err: any) {
      console.warn(`[Gemini OCR] Interactions API falhou para modelo ${modelo}:`, err?.message || err);
      ultimoErro = err;
    }
  }

  // 2ª Estratégia: models.generateContent (compatibilidade direta do SDK)
  const inlineParts = parsedImages.map(img => ({
    inlineData: {
      mimeType: img.mimeType,
      data: img.cleanBase64,
    },
  }));

  for (const modelo of modelosAtivos) {
    try {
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
        },
      });

      const text = response?.text;
      if (text) {
        return extractJsonFromText(text);
      }
    } catch (err: any) {
      console.warn(`[Gemini OCR] generateContent falhou para modelo ${modelo}:`, err?.message || err);
      ultimoErro = err;
    }
  }

  // Se todas as tentativas falharam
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
