import { MapaEntrega, Quinzena, formatarMoeda } from '@/types/domain';

/**
 * Formata data ISO (YYYY-MM-DD) para formato legível DD/MM/AAAA.
 */
export function formatarDataBR(dataIso: string): string {
  if (!dataIso) return '';
  const partes = dataIso.split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  return dataIso;
}

/**
 * Formata data ISO (YYYY-MM-DD) para formato curto DD/MM.
 */
export function formatarDataCurta(dataIso: string): string {
  if (!dataIso) return '';
  const partes = dataIso.split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}`;
  }
  return dataIso;
}

/**
 * Interface com os dados consolidados da conferência para exportação.
 */
export interface DadosConferenciaExportacao {
  quinzena: Quinzena;
  totalViagensReal: number;
  totalViagensFadel: number;
  diferencaViagens: number;
  diferencaCentavos: number;
  mapasFaltantes: Array<{
    mapa: MapaEntrega;
    viagensApp: number;
  }>;
  mapasDivergentes: Array<{
    mapa: MapaEntrega;
    viagensApp: number;
    viagensFadel: number;
    diferenca: number;
  }>;
  mapasExtrasFadel: Array<{
    numeroMapa: string;
    quantidadeViagens: number;
    data?: string;
    motorista?: string;
  }>;
  mapasConciliados: Array<{
    mapa: MapaEntrega;
    viagens: number;
  }>;
}

/**
 * FORMATO 1: RELATÓRIO DO DIA
 * Formato idêntico ao caderno com mapas, motoristas, códigos e viagens realizadas.
 */
export function gerarTextoRelatorioDia(mapas: MapaEntrega[], dataIso: string): string {
  const dataFormatada = formatarDataBR(dataIso);
  const totalViagens = mapas.reduce((acc, m) => acc + m.quantidadeViagens, 0);
  const totalCentavos = mapas.reduce((acc, m) => acc + m.valorTotalCentavos, 0);
  const totalCaminhoes = mapas.length;

  let texto = `🚚 *FRETE PIPA — DIÁRIO DE TRANSBORDO*\n`;
  texto += `📅 *DATA:* ${dataFormatada}${totalCaminhoes > 1 ? ` (${totalCaminhoes} CAMINHÕES)` : ''}\n`;
  texto += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  if (mapas.length === 0) {
    texto += `Nenhum mapa registrado nesta data.\n`;
    return texto;
  }

  mapas.forEach((mapa, idx) => {
    if (totalCaminhoes > 1) {
      texto += `🚛 *CAMINHÃO ${idx + 1} de ${totalCaminhoes}:*\n`;
    }
    texto += `📦 *MAPA:* ${mapa.numeroMapa} | *MOTORISTA:* ${mapa.motorista}\n`;
    texto += `🔹 *Carga:* ${mapa.tipoCarga.toUpperCase()}${mapa.pesoTotalPipaKg ? ` (${mapa.pesoTotalPipaKg} kg)` : ''}\n`;
    texto += `🔹 *Viagens:* ${mapa.quantidadeViagens} viagens (${formatarMoeda(mapa.valorTotalCentavos)})\n`;
    
    if (mapa.codigosClientes && mapa.codigosClientes.length > 0) {
      texto += `📍 *Clientes atendidos em Pipa (${mapa.codigosClientes.length}):*\n`;
      texto += `${mapa.codigosClientes.join(' - ')}\n`;
    } else {
      texto += `📍 *Clientes:* Sem códigos anotados\n`;
    }

    if (mapa.observacoes) {
      texto += `📝 *Obs:* ${mapa.observacoes}\n`;
    }

    if (idx < mapas.length - 1) {
      texto += `\n─────────────────────\n\n`;
    }
  });

  texto += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  texto += `⭐ *TOTAL DO DIA${totalCaminhoes > 1 ? ` (${totalCaminhoes} CAMINHÕES)` : ''}:* ${totalViagens} VIAGENS\n`;
  texto += `💰 *VALOR TOTAL:* ${formatarMoeda(totalCentavos)}\n`;

  return texto;
}

/**
 * FORMATO 2: FECHAMENTO COMPLETO DA QUINZENA (ESPELHO FADEL + AUDITORIA DE CÓDIGOS)
 * Resumo executivo da tabela + lista auditada de códigos por mapa no final.
 */
export function gerarTextoFechamentoQuinzena(quinzena: Quinzena, mapas: MapaEntrega[]): string {
  const mapasOrdenados = [...mapas].sort((a, b) => a.dataOperacao.localeCompare(b.dataOperacao));
  const totalViagens = mapas.reduce((acc, m) => acc + m.quantidadeViagens, 0);
  const totalCentavos = mapas.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

  let texto = `📊 *CONTROLE DE VIAGENS — FRETEIRO PIPA*\n`;
  texto += `🗓️ *Período:* ${quinzena.titulo}\n`;
  texto += `🏢 *Operação:* Fadel Transportes / Ambev (Transbordo Pipa)\n`;
  texto += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  texto += `*TABELA DE VIAGENS REALIZADAS:*\n`;
  texto += `\`MAPA   | DATA  | VIAGENS | TOTAL\`\n`;

  mapasOrdenados.forEach(m => {
    const mapaStr = m.numeroMapa.padEnd(6, ' ');
    const dataStr = formatarDataCurta(m.dataOperacao);
    const viagensStr = `${m.quantidadeViagens}v`.padStart(4, ' ');
    const valorStr = formatarMoeda(m.valorTotalCentavos).replace('R$', '').trim();
    texto += `\`${mapaStr} | ${dataStr} | ${viagensStr}   | R$ ${valorStr}\`\n`;
  });

  texto += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  texto += `⭐ *TOTAL DE VIAGENS:* ${totalViagens} VIAGENS\n`;
  texto += `💵 *VALOR UNITÁRIO:* R$ 52,50\n`;
  texto += `💰 *VALOR TOTAL DA NOTA:* ${formatarMoeda(totalCentavos)}\n`;
  texto += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  texto += `🔍 *DETALHAMENTO DE AUDITORIA (CÓDIGOS POR MAPA):*\n`;
  mapasOrdenados.forEach(m => {
    texto += `\n📌 *Mapa ${m.numeroMapa}* (${formatarDataBR(m.dataOperacao)} - ${m.motorista}):\n`;
    texto += `Viagens: ${m.quantidadeViagens} | Clientes: ${m.codigosClientes?.join(', ') || 'Nenhum'}\n`;
  });

  return texto;
}

/**
 * FORMATO 3: CONTESTAÇÃO INDIVIDUAL DE MAPA
 * Mensagem cirúrgica e cordial para envio imediato no WhatsApp quando a planilha da Fadel
 * vier com contagem a menor de viagens.
 */
export function gerarTextoContestacaoMapa(
  mapa: MapaEntrega,
  viagensPlanilhaFadel: number
): string {
  const dataFormatada = formatarDataBR(mapa.dataOperacao);
  const diferencaViagens = mapa.quantidadeViagens - viagensPlanilhaFadel;
  const diferencaValorCentavos = diferencaViagens * mapa.valorUnitarioCentavos;
  const listaCodigos = mapa.codigosClientes?.join(', ') || '';
  const totalClientes = mapa.codigosClientes?.length || 0;

  let texto = `Olá! Tudo bem?\n\n`;
  texto += `Identifiquei uma divergência no *Mapa ${mapa.numeroMapa}* do dia *${dataFormatada}* (Motorista *${mapa.motorista}*):\n\n`;
  texto += `• Na planilha da Fadel constam: *${viagensPlanilhaFadel} viagens*\n`;
  texto += `• No transbordo real foram realizadas: *${mapa.quantidadeViagens} viagens* (${formatarMoeda(mapa.valorTotalCentavos)})\n`;
  
  if (diferencaViagens > 0) {
    texto += `• Diferença a ajustar: *+${diferencaViagens} viagens* (${formatarMoeda(diferencaValorCentavos)})\n\n`;
  } else if (diferencaViagens < 0) {
    texto += `• Diferença na planilha: *${diferencaViagens} viagens* (Fadel lançou a mais)\n\n`;
  } else {
    texto += `\n`;
  }

  if (totalClientes > 0) {
    texto += `Para comprovação, seguem os *${totalClientes} códigos dos clientes atendidos em Praia da Pipa* nesse mapa:\n`;
    texto += `👉 ${listaCodigos}\n\n`;
  }

  if (mapa.observacoes) {
    texto += `Obs da carga: ${mapa.observacoes}\n\n`;
  }

  texto += `Poderia por gentileza atualizar na planilha para que eu possa emitir a Nota Fiscal com o valor correto? Muito obrigado!`;

  return texto;
}

/**
 * FORMATO 4: CONTESTAÇÃO DE MAPA AUSENTE / FALTANTE NA PLANILHA FADEL
 * Utilizado quando o mapa foi realizado pela equipe mas a Fadel esqueceu de incluir na planilha.
 */
export function gerarTextoMapaFaltanteFadel(mapa: MapaEntrega): string {
  const dataFormatada = formatarDataBR(mapa.dataOperacao);
  const listaCodigos = mapa.codigosClientes?.join(', ') || '';
  const totalClientes = mapa.codigosClientes?.length || 0;

  let texto = `Olá! Tudo bem?\n\n`;
  texto += `Identifiquei que o *Mapa ${mapa.numeroMapa}* do dia *${dataFormatada}* (Motorista *${mapa.motorista}*) *NÃO CONSTA* no fechamento quinzenal da Fadel:\n\n`;
  texto += `• Viagens realizadas no transbordo: *${mapa.quantidadeViagens} viagens* (${formatarMoeda(mapa.valorTotalCentavos)})\n`;
  texto += `• Carga: *${mapa.tipoCarga.toUpperCase()}*\n`;
  texto += `• Valor a ser incluído: *${formatarMoeda(mapa.valorTotalCentavos)}*\n\n`;

  if (totalClientes > 0) {
    texto += `Para comprovação, seguem os *${totalClientes} clientes de Pipa* atendidos nesse mapa:\n`;
    texto += `👉 ${listaCodigos}\n\n`;
  }

  if (mapa.observacoes) {
    texto += `Obs: ${mapa.observacoes}\n\n`;
  }

  texto += `Poderia por gentileza incluir este mapa na planilha para que eu possa emitir a Nota Fiscal com o total correto de viagens? Muito obrigado!`;

  return texto;
}

/**
 * FORMATO 5: RELATÓRIO COMPLETO DO RESULTADO DA CONFERÊNCIA
 * Exporta o laudo consolidado apontando mapas faltantes, divergências de viagens,
 * mapas extras e resumo financeiro completo para envio ao encarregado no WhatsApp.
 */
export function gerarTextoResultadoConferencia(dados: DadosConferenciaExportacao): string {
  const {
    quinzena,
    totalViagensReal,
    totalViagensFadel,
    diferencaViagens,
    diferencaCentavos,
    mapasFaltantes,
    mapasDivergentes,
    mapasExtrasFadel,
    mapasConciliados,
  } = dados;

  let texto = `📋 *RELATÓRIO DE CONFERÊNCIA DE FRETES*\n`;
  texto += `🏢 *Fadel Transportes / Ambev — Transbordo Pipa*\n`;
  texto += `🗓️ *Período:* ${quinzena.titulo}\n`;
  texto += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

  // Resumo Geral
  texto += `📊 *RESUMO GERAL:*\n`;
  texto += `• Real Realizado (App): *${totalViagensReal} viagens* (${formatarMoeda(totalViagensReal * 5250)})\n`;
  texto += `• Planilha Fadel: *${totalViagensFadel} viagens* (${formatarMoeda(totalViagensFadel * 5250)})\n`;

  if (diferencaViagens === 0) {
    texto += `• Saldo de Auditoria: *✅ 100% CONCILIADO (Sem divergências)*\n`;
  } else if (diferencaViagens < 0) {
    texto += `• Saldo de Auditoria: *🚨 FADEL LANÇOU ${Math.abs(diferencaViagens)} VIAGENS A MENOS*\n`;
    texto += `• Valor a regularizar: *${formatarMoeda(Math.abs(diferencaCentavos))} a favor do freteiro*\n`;
  } else {
    texto += `• Saldo de Auditoria: *ℹ️ Fadel lançou +${diferencaViagens} viagens a mais (${formatarMoeda(diferencaCentavos)})*\n`;
  }

  texto += `\n━━━━━━━━━━━━━━━━━━━━━\n`;

  // 1. MAPAS FALTANTES NA PLANILHA DA FADEL
  if (mapasFaltantes.length > 0) {
    const viagensFaltandoTotal = mapasFaltantes.reduce((acc, item) => acc + item.viagensApp, 0);
    texto += `\n🚨 *MAPAS FALTANTES NA PLANILHA FADEL (${mapasFaltantes.length} mapas — Total: ${viagensFaltandoTotal} viagens)*\n`;
    texto += `_Estes mapas foram realizados no transbordo mas NÃO CONSTAM na planilha:_\n\n`;

    mapasFaltantes.forEach(({ mapa }) => {
      texto += `❌ *MAPA ${mapa.numeroMapa}* (${formatarDataBR(mapa.dataOperacao)} - ${mapa.motorista})\n`;
      texto += `   • Viagens: *${mapa.quantidadeViagens} viagens* (${formatarMoeda(mapa.valorTotalCentavos)})\n`;
      texto += `   • Carga: ${mapa.tipoCarga.toUpperCase()}${mapa.pesoTotalPipaKg ? ` (${mapa.pesoTotalPipaKg} kg)` : ''}\n`;
      if (mapa.codigosClientes && mapa.codigosClientes.length > 0) {
        texto += `   • Clientes atendidos (${mapa.codigosClientes.length}): ${mapa.codigosClientes.join(', ')}\n`;
      }
      if (mapa.observacoes) {
        texto += `   • Obs: ${mapa.observacoes}\n`;
      }
      texto += `\n`;
    });
    texto += `━━━━━━━━━━━━━━━━━━━━━\n`;
  }

  // 2. MAPAS COM DIVERGÊNCIA DE QUANTIDADE
  if (mapasDivergentes.length > 0) {
    texto += `\n⚠️ *MAPAS COM DIVERGÊNCIA DE QUANTIDADE (${mapasDivergentes.length} mapas)*\n`;
    texto += `_Mapas presentes na planilha mas com contagem diferente do executado:_\n\n`;

    mapasDivergentes.forEach(({ mapa, viagensApp, viagensFadel, diferenca }) => {
      const difStr = diferenca > 0 ? `+${diferenca}v (Fadel pagou mais)` : `${diferenca}v (Fadel pagou a menos)`;
      const difValor = formatarMoeda(Math.abs(diferenca) * 5250);

      texto += `🔸 *MAPA ${mapa.numeroMapa}* (${formatarDataBR(mapa.dataOperacao)} - ${mapa.motorista})\n`;
      texto += `   • Realizado no App: *${viagensApp} viagens*\n`;
      texto += `   • Na Planilha Fadel: *${viagensFadel} viagens*\n`;
      texto += `   • Divergência: *${difStr}* (${difValor})\n`;
      if (mapa.codigosClientes && mapa.codigosClientes.length > 0) {
        texto += `   • Clientes comprovados (${mapa.codigosClientes.length}): ${mapa.codigosClientes.join(', ')}\n`;
      }
      if (mapa.observacoes) {
        texto += `   • Obs: ${mapa.observacoes}\n`;
      }
      texto += `\n`;
    });
    texto += `━━━━━━━━━━━━━━━━━━━━━\n`;
  }

  // 3. MAPAS EXTRAS NA PLANILHA DA FADEL (SE HOUVER)
  if (mapasExtrasFadel.length > 0) {
    const somaExtras = mapasExtrasFadel.reduce((acc, m) => acc + m.quantidadeViagens, 0);
    texto += `\nℹ️ *MAPAS NA PLANILHA FADEL NÃO LOCALIZADOS NO APP (${mapasExtrasFadel.length} mapas — ${somaExtras} viagens)*\n`;
    mapasExtrasFadel.forEach(extra => {
      texto += `   • Mapa ${extra.numeroMapa} (${extra.motorista || 'Motorista'}${extra.data ? ` - ${extra.data}` : ''}): *${extra.quantidadeViagens} viagens*\n`;
    });
    texto += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  }

  // 4. MAPAS CONCILIADOS (100% OK)
  if (mapasConciliados.length > 0) {
    const totalViagensOk = mapasConciliados.reduce((acc, m) => acc + m.viagens, 0);
    texto += `\n✅ *MAPAS 100% CONCILIADOS (${mapasConciliados.length} mapas — ${totalViagensOk} viagens)*\n`;
    texto += `_Mapas com quantidade de viagens idêntica entre o App e a Fadel._\n`;
  }

  // Mensagem Final
  texto += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  if (mapasFaltantes.length > 0 || mapasDivergentes.length > 0) {
    texto += `💬 *Ajustes solicitados:*\n`;
    texto += `Favor providenciar a inclusão dos mapas faltantes e o ajuste dos mapas divergentes acima para que possamos emitir a Nota Fiscal com o total exato de viagens conciliado. Muito obrigado!`;
  } else {
    texto += `💬 Fechamento 100% conferido e aprovado para emissão de Nota Fiscal!`;
  }

  return texto;
}

/**
 * Copia texto para a área de transferência com fallback.
 */
export async function copiarParaAreaDeTransferencia(texto: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
    // Fallback legado com textarea
    const textarea = document.createElement('textarea');
    textarea.value = texto;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copiado = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copiado;
  } catch (err) {
    console.error('Erro ao copiar para clipboard:', err);
    return false;
  }
}

/**
 * Abre o WhatsApp diretamente com o texto codificado.
 */
export function abrirNoWhatsApp(texto: string): void {
  const urlEncoded = encodeURIComponent(texto);
  const link = `https://wa.me/?text=${urlEncoded}`;
  if (typeof window !== 'undefined') {
    window.open(link, '_blank');
  }
}
