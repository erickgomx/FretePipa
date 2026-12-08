export type TipoFolhaOcr = 'auto' | 'promax' | 'caderno_manual';
export type TipoDocumentoDetectado = 'promax' | 'caderno_manual';

export interface EntregaOcrNormalizada {
  codigoCliente: string;
  nomeCliente: string;
  endereco: string;
  bairro: string;
  pesoKg?: number;
  temRetornavel: boolean;
}

export interface MapaOcrNormalizado {
  numeroMapa: string;
  motorista?: string;
  dataOperacao?: string;
  quantidadeViagens: number | null;
  teveRasura: boolean;
  observacaoOcr?: string;
  entregas: EntregaOcrNormalizada[];
}

export interface ResultadoOcrMapasNormalizado {
  tipoDocumento: TipoDocumentoDetectado;
  mapas: MapaOcrNormalizado[];
  // Campos espelho do primeiro mapa para retrocompatibilidade
  numeroMapa: string;
  dataFolha?: string;
  entregas: EntregaOcrNormalizada[];
}

/**
 * Normaliza datas vindas do OCR (DD/MM/AA, DD/MM/AAAA, DD-MM-AA, AAAA-MM-DD) para AAAA-MM-DD.
 */
export function normalizarDataOcr(valor?: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpo = valor.trim();
  if (!limpo) return undefined;

  // Formato ISO YYYY-MM-DD
  const isoMatch = limpo.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (isoMatch) {
    const ano = parseInt(isoMatch[1], 10);
    const mes = parseInt(isoMatch[2], 10);
    const dia = parseInt(isoMatch[3], 10);
    if (ano >= 2000 && ano <= 2099 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31) {
      return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
    return undefined;
  }

  // Formato brasileiro DD/MM/AA ou DD/MM/AAAA (com ou sem espaços)
  const brMatch = limpo.match(/(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{2,4})/);
  if (brMatch) {
    const dia = parseInt(brMatch[1], 10);
    const mes = parseInt(brMatch[2], 10);
    let ano = parseInt(brMatch[3], 10);
    if (brMatch[3].length === 2) {
      ano = 2000 + ano;
    }
    if (ano >= 2000 && ano <= 2099 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31) {
      return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }

  return undefined;
}

/**
 * Normaliza o código numérico de cliente removendo pontos, espaços ou símbolos acidentais (ex: "65.260" -> "65260").
 */
export function normalizarCodigoClienteOcr(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const apenasDigitos = String(valor).replace(/\D/g, '');
  if (!apenasDigitos || apenasDigitos.length > 12) return '';
  return apenasDigitos;
}

function normalizarNumeroMapa(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor).trim();
  if (!texto) return '';
  const digitos = texto.replace(/\D/g, '');
  return digitos || texto;
}

function normalizarQuantidadeViagens(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    const arredondado = Math.round(valor);
    return arredondado >= 1 && arredondado <= 50 ? arredondado : null;
  }
  if (typeof valor === 'string') {
    const match = valor.match(/\d+/);
    if (match) {
      const num = parseInt(match[0], 10);
      return num >= 1 && num <= 50 ? num : null;
    }
  }
  return null;
}

function normalizarEntregasLista(rawMapa: any, isCadernoManual: boolean): EntregaOcrNormalizada[] {
  const listaBruta = Array.isArray(rawMapa?.entregas)
    ? rawMapa.entregas
    : Array.isArray(rawMapa?.codigosClientes)
    ? rawMapa.codigosClientes
    : [];

  const entregas: EntregaOcrNormalizada[] = [];
  const codigosVistos = new Set<string>();

  for (const item of listaBruta) {
    let codigo = '';
    let nomeCliente = '';
    let endereco = '';
    let bairro = isCadernoManual ? 'PIPA' : '';
    let pesoKg: number | undefined;
    let temRetornavel = isCadernoManual ? true : false;

    if (typeof item === 'string' || typeof item === 'number') {
      codigo = normalizarCodigoClienteOcr(item);
    } else if (item && typeof item === 'object') {
      codigo = normalizarCodigoClienteOcr(
        item.codigoCliente ?? item.codigo ?? item.cod ?? item.idCliente
      );
      nomeCliente = typeof item.nomeCliente === 'string'
        ? item.nomeCliente.trim()
        : typeof item.razaoSocial === 'string'
        ? item.razaoSocial.trim()
        : typeof item.nome === 'string'
        ? item.nome.trim()
        : '';
      endereco = typeof item.endereco === 'string' ? item.endereco.trim() : '';
      const bairroLido = typeof item.bairro === 'string' ? item.bairro.trim() : '';
      bairro = bairroLido || (isCadernoManual ? 'PIPA' : '');
      if (typeof item.pesoKg === 'number' && Number.isFinite(item.pesoKg) && item.pesoKg > 0) {
        pesoKg = item.pesoKg;
      }
      if (typeof item.temRetornavel === 'boolean') {
        temRetornavel = item.temRetornavel;
      }
    }

    if (!codigo || codigosVistos.has(codigo)) continue;
    codigosVistos.add(codigo);

    entregas.push({
      codigoCliente: codigo,
      nomeCliente,
      endereco,
      bairro,
      pesoKg,
      temRetornavel,
    });
  }

  return entregas;
}

function detectarTipoDocumento(raw: any, tipoSolicitado: TipoFolhaOcr): TipoDocumentoDetectado {
  if (tipoSolicitado === 'promax' || tipoSolicitado === 'caderno_manual') {
    return tipoSolicitado;
  }

  if (raw?.tipoDocumento === 'caderno_manual') {
    return 'caderno_manual';
  }
  if (raw?.tipoDocumento === 'promax') {
    return 'promax';
  }

  const mapasBrutos = Array.isArray(raw?.mapas) ? raw.mapas : raw ? [raw] : [];
  const pareceCaderno = mapasBrutos.some((m: any) => {
    const temViagemOuMotorista =
      normalizarQuantidadeViagens(m?.quantidadeViagens ?? m?.viagens) !== null ||
      (typeof m?.motorista === 'string' && m.motorista.trim().length > 0);
    const entregas = Array.isArray(m?.entregas) ? m.entregas : [];
    const entregasSemEndereco =
      entregas.length === 0 ||
      entregas.every((e: any) => typeof e === 'string' || typeof e === 'number' || !e?.endereco);
    return temViagemOuMotorista && entregasSemEndereco;
  });

  return pareceCaderno ? 'caderno_manual' : 'promax';
}

/**
 * Normaliza o JSON retornado pela IA (Promax legado, Promax multi-bloco ou Caderno Manual)
 * para uma estrutura unificada com suporte a múltiplos caminhões por foto.
 */
export function normalizarRespostaOcrMapas(
  raw: any,
  tipoSolicitado: TipoFolhaOcr = 'auto'
): ResultadoOcrMapasNormalizado {
  const tipoDocumento = detectarTipoDocumento(raw, tipoSolicitado);
  const isCadernoManual = tipoDocumento === 'caderno_manual';

  const blocosBrutos: any[] =
    Array.isArray(raw?.mapas) && raw.mapas.length > 0
      ? raw.mapas
      : raw && typeof raw === 'object'
      ? [raw]
      : [];

  let ultimaDataValida = normalizarDataOcr(raw?.dataFolha ?? raw?.dataOperacao ?? raw?.data);
  const mapasNormalizados: MapaOcrNormalizado[] = [];

  for (const bloco of blocosBrutos) {
    if (!bloco || typeof bloco !== 'object') continue;

    const numeroMapa = normalizarNumeroMapa(bloco.numeroMapa ?? bloco.mapa);
    const motoristaBruto = typeof bloco.motorista === 'string' ? bloco.motorista.trim().toUpperCase() : '';
    const motorista = motoristaBruto || undefined;

    const dataLida = normalizarDataOcr(bloco.dataOperacao ?? bloco.dataFolha ?? bloco.data);
    if (dataLida) {
      ultimaDataValida = dataLida;
    }
    const dataOperacao = dataLida || ultimaDataValida;

    const quantidadeViagens = normalizarQuantidadeViagens(
      bloco.quantidadeViagens ?? bloco.viagens
    );
    const teveRasura = Boolean(bloco.teveRasura);
    const observacaoOcr =
      typeof bloco.observacaoOcr === 'string' && bloco.observacaoOcr.trim()
        ? bloco.observacaoOcr.trim()
        : undefined;

    const entregas = normalizarEntregasLista(bloco, isCadernoManual);

    // Descarta blocos totalmente vazios
    if (!numeroMapa && entregas.length === 0) continue;

    mapasNormalizados.push({
      numeroMapa,
      motorista,
      dataOperacao,
      quantidadeViagens,
      teveRasura,
      observacaoOcr,
      entregas,
    });
  }

  const primeiro = mapasNormalizados[0];

  return {
    tipoDocumento,
    mapas: mapasNormalizados,
    numeroMapa: primeiro?.numeroMapa || '',
    dataFolha: primeiro?.dataOperacao,
    entregas: primeiro?.entregas || [],
  };
}
