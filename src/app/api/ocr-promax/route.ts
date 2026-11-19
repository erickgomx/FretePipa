import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runGeminiMultimodalOcr } from '@/services/geminiOcrService';

export const maxDuration = 120; // Permite até 120s no Vercel para mapas com muitas fotos/itens
export const dynamic = 'force-dynamic';

const OcrPromaxRequestSchema = z.object({
  imagensBase64: z.array(z.string().min(10)).min(1).max(5),
});

export async function POST(req: NextRequest) {
  try {
    // 1. Validação do PIN de Acesso (AppSec)
    const pinServidor = process.env.APP_ACCESS_PIN?.trim();
    if (pinServidor) {
      const pinCliente = req.headers.get('x-app-pin')?.trim();
      if (!pinCliente || pinCliente !== pinServidor) {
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
          erro: 'GEMINI_API_KEY não configurada no servidor. Cadastre o mapa manualmente.',
        },
        { status: 503 }
      );
    }

    // 3. Validação do Payload
    const body = await req.json();
    const parseResult = OcrPromaxRequestSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { erro: 'Payload inválido. Envie ao menos uma imagem em Base64.' },
        { status: 400 }
      );
    }

    const { imagensBase64 } = parseResult.data;

    const systemPrompt = `Você é um perito em digitalização de folhas de despacho logístico da Ambev/Promax para a operação de transbordo Praia da Pipa / Tibau do Sul.
Sua missão é extrair com precisão cirúrgica todas as entregas listadas na folha impressa (incluindo número do mapa e dados dos clientes).

REGRAS DE LEITURA E HIGIENIZAÇÃO:
1. Extraia o número do Mapa (ou Remessa/Carga) presente no cabeçalho (ex: "76210", "75988").
2. Identifique cada linha ou bloco de entrega para clientes.
3. Para cada entrega, extraia:
   - codigoCliente: código numérico do cliente/PDV (ex: "54029", "64975", "1133").
   - nomeCliente: nome comercial ou razão social REAL lido na folha (ex: "TRIO RESTO GRILL", "MERCADINHO PIPA"). Nunca substitua por "Cliente 999" ou placeholders genéricos.
   - endereco: logradouro completo se presente (incluindo cidade/localidade se impressa).
   - bairro: bairro ou localidade impresso na folha (ex: "PIPA", "CENTRO", "PRAIA DA PIPA", "SIBAUMA", "GOIANINHA", "CACIMBINHAS", "TIBAU DO SUL"). Se não legível, retorne "" (não assuma "PIPA" automaticamente).
   - pesoKg: peso total das mercadorias daquele cliente em kg, se legível.
   - temRetornavel: true se houver qualquer item retornável (600ml, 1L, Litrão, Garrafeira, Engradado, Retornável, CX RET, Vasilhame), false se for exclusivamente descartável (lata, pet, one way).
4. Ignore cabeçalhos repetidos e totalizadores parciais como se fossem clientes.
5. Retorne obrigatoriamente um objeto JSON com as propriedades 'numeroMapa' e a lista 'entregas'.`;

    const promptText = 'Analise as imagens da folha Promax anexa e extraia todos os dados de entregas conforme as instruções em formato JSON.';

    // Executa via runner resiliente (Interactions API / gemini-3.8-flash com fallback seguro para gemini-3.5-flash-lite)
    const jsonExtraido = await runGeminiMultimodalOcr({
      apiKey,
      systemPrompt,
      promptText,
      imagensBase64,
    });

    return NextResponse.json({
      sucesso: true,
      dados: jsonExtraido,
    });
  } catch (erro: any) {
    console.error('[API OCR Promax] Erro:', erro);
    let mensagemAmigavel = erro?.message || 'Falha na leitura inteligente da folha Promax.';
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
