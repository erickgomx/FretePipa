/**
 * Motor de Geofencing Lógico para Praia da Pipa (Tibau do Sul - RN)
 * 
 * Regra de Negócio:
 * Os relatórios de transporte e faturamento (Promax / Fadel) registram genericamente
 * a cidade como "TIBAU DO SUL" para toda a microrregião.
 * 
 * Este serviço analisa criticamente os campos de Endereço, Bairro e Complemento,
 * aplicando uma Whitelist rigorosa de logradouros de Pipa e uma Blacklist de localidades
 * vizinhas que não fazem parte da vila de transbordo.
 */

export interface ResultadoFiltroPipa {
  pertenceAPipa: boolean;
  motivo: string;
  termoDetectado?: string;
  segregadoParaRevisao: boolean;
}

// Termos da Whitelist (Garante pertencimento à vila de Pipa)
export const WHITELIST_PIPA = [
  'PRAIA DA PIPA',
  'PRAIA DE PIPA',
  'PIPA',
  'BAIA DOS GOLFINHOS',
  'BAIA DE GOLFINHOS',
  'GOLFINHOS',
  'RUA DO CEU',
  'DO CEU',
  'SAO SEBASTIAO',
  'LARGO SAO SEBASTIAO',
  'LAGO SAO SEBASTIAO',
  'ALBACORA',
  'RUA ALBACORA',
  'ORLA',
  'ORLA DA PRAIA',
  'ORLA MARIT',
  'PRAIA DO CENTRO',
  'CABELEIRA',
  'RUA DA CABELEIRA',
  'RUA DO MORRO',
  'DO MORRO',
  'BEM-TE-VI',
  'BEM TE VI',
  'BEMTEVI',
  'DOS BEM-TE-VIS',
  'CHAPA',
  'LAGES',
  'DOLPHIN',
  'VILA DE PIPA',
  'ANEL VIARIO DE PIPA',
] as const;

// Termos da Blacklist (Localidades fora da área de transbordo de Pipa)
export const BLACKLIST_REGIONAL = [
  'GOIANINHA',
  'SIBAUMA',
  'SIBAÚMA',
  'CABECEIRAS',
  'MUNIM',
  'PIAU',
  'BELA VISTA',
  'SEDE ADMINISTRATIVA',
  'PRAIA DO GIZ',
  'CACIMBINHAS',
  'CENTRO DE TIBAU',
  'TIBAU SEDE',
  'LAGOINHA',
  'MANIMBU',
] as const;

/**
 * Remove acentos, caracteres especiais duplicados e converte para caixa alta.
 */
export function normalizarTexto(texto: string = ''): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Avalia se o endereço/bairro pertence à rota de transbordo de Praia da Pipa.
 */
export function analisarPertenceAPipa(
  endereco: string = '',
  bairro: string = '',
  clienteCatalogo?: { pertenceAPipa?: boolean; motivoBanimento?: string } | null
): ResultadoFiltroPipa {
  // 0. Decisão manual soberana do operador no catálogo de clientes
  if (clienteCatalogo) {
    if (clienteCatalogo.pertenceAPipa === false) {
      return {
        pertenceAPipa: false,
        motivo: clienteCatalogo.motivoBanimento
          ? `Banido manualmente: ${clienteCatalogo.motivoBanimento}`
          : 'Cliente banido manualmente (fora da rota de Pipa)',
        termoDetectado: 'BANIDO MANUAL',
        segregadoParaRevisao: true,
      };
    }
    if (clienteCatalogo.pertenceAPipa === true) {
      return {
        pertenceAPipa: true,
        motivo: 'Cliente confirmado no catálogo de Pipa',
        termoDetectado: 'CATÁLOGO PIPA',
        segregadoParaRevisao: false,
      };
    }
  }

  const enderecoNormalizado = normalizarTexto(endereco);
  const bairroNormalizado = normalizarTexto(bairro);
  const textoCompleto = `${bairroNormalizado} ${enderecoNormalizado}`.trim();

  // 1. Verificação prioritária de Blacklist (Exclusão explícita)
  for (const termoBlacklist of BLACKLIST_REGIONAL) {
    const termoNorm = normalizarTexto(termoBlacklist);
    // Regex com word boundary aproximado
    const padrao = new RegExp(`(^|\\s)${termoNorm}(\\s|$)`, 'i');
    if (padrao.test(textoCompleto)) {
      return {
        pertenceAPipa: false,
        motivo: `Localidade excluída da rota de Pipa (${termoBlacklist})`,
        termoDetectado: termoBlacklist,
        segregadoParaRevisao: true,
      };
    }
  }

  // 2. Verificação de Whitelist (Inclusão explícita em Pipa)
  for (const termoWhitelist of WHITELIST_PIPA) {
    const termoNorm = normalizarTexto(termoWhitelist);
    if (textoCompleto.includes(termoNorm)) {
      return {
        pertenceAPipa: true,
        motivo: `Endereço/bairro reconhecido em Pipa (${termoWhitelist})`,
        termoDetectado: termoWhitelist,
        segregadoParaRevisao: false,
      };
    }
  }

  // 3. Caso especial para "CENTRO" sem menção a Pipa
  if (textoCompleto.includes('CENTRO')) {
    // Se cita Tibau do Sul sede sem Pipa, exclui
    if (textoCompleto.includes('TIBAU') && !textoCompleto.includes('PIPA')) {
      return {
        pertenceAPipa: false,
        motivo: 'Centro de Tibau do Sul (fora do anel de Pipa)',
        termoDetectado: 'CENTRO TIBAU',
        segregadoParaRevisao: true,
      };
    }
    // Caso contrário, centro ambíguo: mantém com observação
    return {
      pertenceAPipa: true,
      motivo: 'Centro comercial (atribuído preventivamente a Pipa)',
      termoDetectado: 'CENTRO',
      segregadoParaRevisao: false,
    };
  }

  // 4. Default: se não caiu na blacklist nem na whitelist expressa
  // É segregado para revisão do operador
  return {
    pertenceAPipa: false,
    motivo: 'Endereço não identificado na rota padrão de Pipa (Revisão manual)',
    segregadoParaRevisao: true,
  };
}
