import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runGeminiMultimodalOcr } from '@/services/geminiOcrService';
import { normalizarRespostaOcrMapas, TipoFolhaOcr } from '@/services/ocrMapaParser';

export const maxDuration = 120; // Permite até 120s no Vercel para mapas com muitas fotos/itens
export const dynamic = 'force-dynamic';

const OcrPromaxRequestSchema = z.object({
  imagensBase64: z.array(z.string().min(10)).min(1).max(10),
  tipoFolha: z.enum(['auto', 'promax', 'caderno_manual']).optional().default('auto'),
});

const PROMPT_PROMAX = `Você é um perito em digitalização de folhas de despacho logístico da Ambev/Promax para a operação de transbordo Praia da Pipa / Tibau do Sul.
Sua missão é extrair com precisão cirúrgica todas as entregas listadas na folha impressa.

REGRAS DE LEITURA E HIGIENIZAÇÃO (PROMAX):
1. Retorne "tipoDocumento": "promax" e um array "mapas" (normalmente 1 objeto consolidado para a folha).
2. Extraia "numeroMapa" (ou Remessa/Carga) presente no cabeçalho (ex: "76210", "75988") e "dataOperacao" no formato "YYYY-MM-DD" se visível.
3. Para cada entrega em "entregas", extraia:
   - codigoCliente: código numérico do cliente/PDV (ex: "54029", "64975", "1133").
   - nomeCliente: nome comercial ou razão social REAL lido na folha (ex: "TRIO RESTO GRILL", "MERCADINHO PIPA"). Nunca substitua por "Cliente 999" ou placeholders genéricos.
   - endereco: logradouro completo se presente (incluindo cidade/localidade se impressa).
   - bairro: bairro ou localidade impresso na folha (ex: "PIPA", "CENTRO", "PRAIA DA PIPA", "SIBAUMA", "GOIANINHA", "CACIMBINHAS", "TIBAU DO SUL"). Se não legível, retorne "" (não assuma "PIPA" automaticamente).
   - pesoKg: peso total das mercadorias daquele cliente em kg, se legível.
   - temRetornavel: true se houver qualquer item retornável (600ml, 1L, Litrão, Garrafeira, Engradado, Retornável, CX RET, Vasilhame), false se for exclusivamente descartável (lata, pet, one way).
4. Ignore cabeçalhos repetidos e totalizadores parciais como se fossem clientes.`;

const PROMPT_CADERNO_MANUAL = `Você é um perito em digitalização de cadernos operacionais manuscritos usados no transbordo de entregas da Praia da Pipa (Fadel / Ambev).

ESTRUTURA DA FOLHA MANUAL DE CADERNO PAUTADO:
- Uma mesma página pode conter 1 OU MAIS blocos/caminhões separados por uma linha horizontal (reta ou ondulada), frequentemente na mesma data.
- Cada bloco contém de cima para baixo:
  1. Data no topo (ex: "03/12/26", "04/12/26") -> converta para "YYYY-MM-DD" (ex: "2026-12-03"). Se um bloco abaixo não repetir a data, herde a data do bloco acima.
  2. Linha "MAPA: <número> <MOTORISTA>" (ex: "MAPA: 78228 SIDNEY", "MAPA: 78238 ARNALDO", "MAPA: 78280 Carro da Casa", "MAPA: 78279 EVALDIR"). O motorista pode ser nome composto como "CARRO DA CASA".
  3. Lista de códigos de clientes iniciada por "CÓDIGO:" (ou "CODIGO:"). Os códigos podem estar em 1 coluna ou em 2 COLUNAS LADO A LADO (com ou sem linha vertical separando as colunas).
  4. Quantidade de viagens escrita como "<N> viagens" ou "<N> viagem", podendo estar À ESQUERDA dos códigos (quando há 2 colunas) ou À DIREITA dos códigos (quando há 1 coluna).

REGRAS CRÍTICAS DE LEITURA DE CALIGRAFIA, RASURAS E VERSO:
1. Retorne "tipoDocumento": "caderno_manual" e "mapas" como um array ordenado de cima para baixo contendo UM objeto para cada bloco/caminhão encontrado.
2. Em cada mapa:
   - numeroMapa: apenas dígitos do mapa (ex: "78228").
   - motorista: nome do motorista em MAIÚSCULAS (ex: "SIDNEY", "ARNALDO", "CARRO DA CASA", "EVALDIR").
   - dataOperacao: data no formato "YYYY-MM-DD".
   - quantidadeViagens: número inteiro final de viagens lido em "<N> viagens" (ex: 5, 9, 4). Se estiver sobrescrito/corrigido (rasurado para outro número), use o VALOR FINAL CORRIGIDO.
   - teveRasura: true se houver qualquer código riscado/rabiscado ou número de viagens sobrescrito/corrigido neste bloco; caso contrário false.
   - observacaoOcr: se teveRasura for true, descreva brevemente o que foi corrigido/ignorado (ex: "1 código rabiscado ignorado; viagens corrigidas para 4"); se não houver rasura, "".
   - entregas: extraia TODOS os códigos válidos em todas as colunas (1 ou 2 colunas). Remova pontos ou espaços acidentais no meio dos dígitos (ex: "65.260" -> "65260"). Para cada código, retorne:
     { "codigoCliente": "65260", "nomeCliente": "", "endereco": "", "bairro": "PIPA", "temRetornavel": true }.
3. REGRA ABSOLUTA PARA RASURAS: IGNORE COMPLETAMENTE qualquer código riscado, rabiscado ou apagado à caneta. Não o inclua em "entregas".
4. REGRA ABSOLUTA PARA TRANSPARÊNCIA DO VERSO: Ignore completamente qualquer escrita espelhada, apagada ou translúcida que esteja vazando do verso da folha pautada. Leia apenas a tinta forte escrita na face frontal da folha.`;

const PROMPT_AUTO = `Você é um perito em digitalização logística para o transbordo de entregas da Praia da Pipa (Ambev / Fadel).
Primeiro identifique o formato da imagem:
- "promax": folha impressa do sistema Promax/Ambev com tabela de clientes, endereços, bairros e pesos.
- "caderno_manual": página de caderno pautado escrita à mão com data, "MAPA: <número> <MOTORISTA>", "CÓDIGO:" e "<N> viagens", podendo ter 1 ou mais caminhões na mesma folha.

Se identificar "promax", aplique estas regras:
${PROMPT_PROMAX}

Se identificar "caderno_manual", aplique estas regras:
${PROMPT_CADERNO_MANUAL}

Retorne sempre JSON válido com a estrutura:
{
  "tipoDocumento": "promax" | "caderno_manual",
  "mapas": [
    {
      "numeroMapa": "78228",
      "motorista": "SIDNEY",
      "dataOperacao": "2026-12-03",
      "quantidadeViagens": 5,
      "teveRasura": false,
      "observacaoOcr": "",
      "entregas": [
        { "codigoCliente": "6531", "nomeCliente": "", "endereco": "", "bairro": "PIPA", "temRetornavel": true }
      ]
    }
  ]
}`;

function construirPrompts(tipoFolha: TipoFolhaOcr): { systemPrompt: string; promptText: string } {
  if (tipoFolha === 'promax') {
    return {
      systemPrompt: `${PROMPT_PROMAX}

Retorne obrigatoriamente JSON válido no formato:
{
  "tipoDocumento": "promax",
  "mapas": [
    {
      "numeroMapa": "76210",
      "dataOperacao": "2026-12-03",
      "entregas": [
        {
          "codigoCliente": "54029",
          "nomeCliente": "NOME REAL",
          "endereco": "LOGRADOURO",
          "bairro": "PIPA",
          "pesoKg": 450,
          "temRetornavel": true
        }
      ]
    }
  ]
}`,
      promptText:
        'Analise as imagens da folha impressa Promax anexa e extraia todos os dados de entregas em formato JSON.',
    };
  }

  if (tipoFolha === 'caderno_manual') {
    return {
      systemPrompt: `${PROMPT_CADERNO_MANUAL}

Retorne obrigatoriamente JSON válido no formato:
{
  "tipoDocumento": "caderno_manual",
  "mapas": [
    {
      "numeroMapa": "78228",
      "motorista": "SIDNEY",
      "dataOperacao": "2026-12-03",
      "quantidadeViagens": 5,
      "teveRasura": false,
      "observacaoOcr": "",
      "entregas": [
        { "codigoCliente": "6531", "nomeCliente": "", "endereco": "", "bairro": "PIPA", "temRetornavel": true }
      ]
    }
  ]
}`,
      promptText:
        'Analise as imagens da folha manuscrita do caderno operacional, separe cada bloco/caminhão em "mapas", ignore códigos riscados e transparência do verso, e retorne tudo em formato JSON.',
    };
  }

  return {
    systemPrompt: PROMPT_AUTO,
    promptText:
      'Identifique automaticamente se as imagens são de folha impressa Promax ou folha manual de caderno, e extraia todos os mapas e entregas em formato JSON.',
  };
}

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
        { erro: 'Payload inválido. Envie de 1 a 10 imagens em Base64.' },
        { status: 400 }
      );
    }

    const { imagensBase64, tipoFolha } = parseResult.data;
    const { systemPrompt, promptText } = construirPrompts(tipoFolha);

    // Caderno manuscrito e detecção automática priorizam o modelo de maior acurácia em caligrafia/rasuras
    const modelosPrioritarios =
      tipoFolha === 'promax'
        ? ['gemini-3.5-flash-lite', 'gemini-3.8-flash']
        : ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
    const timeoutMs = tipoFolha === 'promax' ? 28000 : 38000;

    const jsonExtraido = await runGeminiMultimodalOcr({
      apiKey,
      systemPrompt,
      promptText,
      imagensBase64,
      modelosPrioritarios,
      timeoutMs,
    });

    const dadosNormalizados = normalizarRespostaOcrMapas(jsonExtraido, tipoFolha);

    return NextResponse.json({
      sucesso: true,
      dados: dadosNormalizados,
    });
  } catch (erro: any) {
    console.error('[API OCR Promax] Erro:', erro);
    let mensagemAmigavel = erro?.message || 'Falha na leitura inteligente da folha.';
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
