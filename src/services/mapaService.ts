import {
  MapaEntrega,
  Quinzena,
  CatalogoCliente,
  calcularTotalCentavos,
  TARIFA_PADRAO_CENTAVOS,
  TipoCarga,
  ClienteMapa,
} from '@/types/domain';
import { db } from '@/db/localDb';
import { agendarSincronizacaoSilenciosa } from '@/services/syncEngine';

// Geração de UUID compatível com browsers e node
function gerarUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Formata um objeto Date para YYYY-MM-DD local sem desvios de fuso.
 */
export function formatarDataISO(data: Date = new Date()): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Retorna o último dia de um mês específico.
 */
function obterUltimoDiaMes(ano: number, mesZeroIndex: number): number {
  return new Date(ano, mesZeroIndex + 1, 0).getDate();
}

/**
 * Encontra uma quinzena aberta que abranja a data, ou cria automaticamente uma nova.
 * Ciclo padrão:
 * - 1ª Quinzena: Dia 01 ao dia 15
 * - 2ª Quinzena: Dia 16 ao último dia do mês
 */
export async function obterOuCriarQuinzenaParaData(dataOperacaoStr: string): Promise<Quinzena> {
  const data = new Date(`${dataOperacaoStr}T12:00:00`);
  const ano = data.getFullYear();
  const mesIndex = data.getMonth();
  const dia = data.getDate();

  // 1. Procura quinzena aberta que já englobe a data
  const quinzenasAbertas = await db.quinzenas
    .filter(q => q.status === 'aberta' && dataOperacaoStr >= q.dataInicio && dataOperacaoStr <= q.dataFim)
    .toArray();

  if (quinzenasAbertas.length > 0) {
    return quinzenasAbertas[0];
  }

  // 2. Se não existir, calcula os limites da quinzena padrão
  const mesesAbreviados = [
    'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
    'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
  ];
  const mesNome = mesesAbreviados[mesIndex];

  let dataInicio: string;
  let dataFim: string;
  let titulo: string;

  if (dia <= 15) {
    dataInicio = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-01`;
    dataFim = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-15`;
    titulo = `1ª Quinzena ${mesNome}/${ano} (01/${String(mesIndex + 1).padStart(2, '0')} a 15/${String(mesIndex + 1).padStart(2, '0')})`;
  } else {
    const ultimoDia = obterUltimoDiaMes(ano, mesIndex);
    dataInicio = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-16`;
    dataFim = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-${ultimoDia}`;
    titulo = `2ª Quinzena ${mesNome}/${ano} (16/${String(mesIndex + 1).padStart(2, '0')} a ${ultimoDia}/${String(mesIndex + 1).padStart(2, '0')})`;
  }

  // Verifica se já existe quinzena com esses limites exatos mesmo fechada
  const existente = await db.quinzenas
    .filter(q => q.dataInicio === dataInicio && q.dataFim === dataFim)
    .first();

  if (existente) {
    return existente;
  }

  // Cria nova quinzena
  const novaQuinzena: Quinzena = {
    id: gerarUUID(),
    titulo,
    dataInicio,
    dataFim,
    status: 'aberta',
    totalViagens: 0,
    valorTotalCentavos: 0,
    sincronizado: false,
    atualizadoEm: Date.now(),
  };

  await db.quinzenas.add(novaQuinzena);
  return novaQuinzena;
}

/**
 * Obtém a tarifa unitária padrão salva em configurações (ou fallback de R$ 52,50).
 */
export async function obterTarifaPadrao(): Promise<number> {
  const cfg = await db.configuracoes.get('tarifaPadraoCentavos');
  if (cfg && typeof cfg.valor === 'number') {
    return cfg.valor;
  }
  return TARIFA_PADRAO_CENTAVOS;
}

/**
 * Obtém o último motorista registrado para pré-preenchimento ágil.
 */
export async function obterUltimoMotorista(): Promise<string> {
  const cfg = await db.configuracoes.get('ultimoMotorista');
  if (cfg && typeof cfg.valor === 'string' && cfg.valor.trim().length > 0) {
    return cfg.valor;
  }
  return 'DIOGO';
}

/**
 * Sugere a quantidade inicial de viagens baseada no tipo de carga e peso.
 */
export function sugerirQuantidadeViagens(
  tipoCarga: TipoCarga,
  pesoPipaKg?: number
): number {
  let baseViagens = (tipoCarga === 'retornavel' || tipoCarga === 'mista') ? 4 : 2;

  if (pesoPipaKg && pesoPipaKg > 1500) {
    // Estimativa de ~900kg por viagem em veículo leve
    const viagensPorPeso = Math.ceil(pesoPipaKg / 900);
    return Math.max(baseViagens, viagensPorPeso);
  }

  return baseViagens;
}

export interface DadosCriacaoMapa {
  numeroMapa: string;
  motorista: string;
  dataOperacao: string; // YYYY-MM-DD
  tipoCarga: TipoCarga;
  quantidadeViagens: number;
  codigosClientes: string[];
  clientesDetalhados?: ClienteMapa[];
  pesoTotalPipaKg?: number;
  observacoes?: string;
  valorUnitarioCentavos?: number;
}

/**
 * Criação transacional de um novo Mapa de entrega com atualização da Quinzena e do Catálogo.
 */
export async function criarMapa(dados: DadosCriacaoMapa): Promise<MapaEntrega> {
  const tarifaUnit = dados.valorUnitarioCentavos ?? (await obterTarifaPadrao());
  const valorTotalCentavos = calcularTotalCentavos(dados.quantidadeViagens, tarifaUnit);
  const quinzena = await obterOuCriarQuinzenaParaData(dados.dataOperacao);

  const novoMapa: MapaEntrega = {
    id: gerarUUID(),
    quinzenaId: quinzena.id,
    numeroMapa: dados.numeroMapa.trim(),
    motorista: dados.motorista.trim().toUpperCase(),
    dataOperacao: dados.dataOperacao,
    tipoCarga: dados.tipoCarga,
    quantidadeViagens: dados.quantidadeViagens,
    valorUnitarioCentavos: tarifaUnit,
    valorTotalCentavos,
    codigosClientes: dados.codigosClientes.map(c => c.trim()),
    clientesDetalhados: dados.clientesDetalhados || [],
    pesoTotalPipaKg: dados.pesoTotalPipaKg,
    observacoes: dados.observacoes?.trim(),
    sincronizado: false,
    deletado: false,
    atualizadoEm: Date.now(),
  };

  await db.transaction('rw', [db.mapas, db.quinzenas, db.catalogoClientes, db.configuracoes], async () => {
    // 1. Salva o Mapa
    await db.mapas.add(novoMapa);

    // 2. Guarda o último motorista para atalhos
    await db.configuracoes.put({
      chave: 'ultimoMotorista',
      valor: novoMapa.motorista,
      atualizadoEm: Date.now(),
    });

    // 3. Atualiza frequência dos clientes conhecidos ou cadastra novos
    for (const codigo of novoMapa.codigosClientes) {
      const clienteExistente = await db.catalogoClientes.get(codigo);
      if (clienteExistente) {
        await db.catalogoClientes.update(codigo, {
          frequenciaUso: (clienteExistente.frequenciaUso || 0) + 1,
          atualizadoEm: Date.now(),
        });
      } else {
        // Encontra detalhes se fornecidos
        const detalhe = novoMapa.clientesDetalhados?.find(c => c.codigo === codigo);
        await db.catalogoClientes.put({
          codigo,
          nome: detalhe?.nome || `Cliente ${codigo}`,
          endereco: detalhe?.endereco || 'Praia da Pipa',
          bairro: detalhe?.bairro || 'PIPA',
          pertenceAPipa: true,
          sincronizado: false,
          deletado: false,
          frequenciaUso: 1,
          atualizadoEm: Date.now(),
        });
      }
    }

    // 4. Recalcula a Quinzena
    await recalcularTotaisQuinzenaInterno(quinzena.id);
  });

  agendarSincronizacaoSilenciosa();
  return novoMapa;
}

/**
 * Ajusta a quantidade de viagens de um Mapa existente com atualização imediata de valores.
 */
export async function atualizarViagensMapa(mapaId: string, novaQuantidade: number): Promise<void> {
  if (novaQuantidade < 1) return;

  await db.transaction('rw', [db.mapas, db.quinzenas], async () => {
    const mapa = await db.mapas.get(mapaId);
    if (!mapa || mapa.deletado) return;

    const novoValorTotal = calcularTotalCentavos(novaQuantidade, mapa.valorUnitarioCentavos);

    await db.mapas.update(mapaId, {
      quantidadeViagens: novaQuantidade,
      valorTotalCentavos: novoValorTotal,
      sincronizado: false,
      atualizadoEm: Date.now(),
    });

    await recalcularTotaisQuinzenaInterno(mapa.quinzenaId);
  });

  agendarSincronizacaoSilenciosa();
}

/**
 * Atualização completa de dados de um Mapa.
 */
export async function atualizarMapa(dados: Partial<MapaEntrega> & { id: string }): Promise<void> {
  await db.transaction('rw', [db.mapas, db.quinzenas], async () => {
    const mapaAtual = await db.mapas.get(dados.id);
    if (!mapaAtual) throw new Error('Mapa não encontrado para atualização');

    const novaQuantidade = dados.quantidadeViagens ?? mapaAtual.quantidadeViagens;
    const novoValorUnitario = dados.valorUnitarioCentavos ?? mapaAtual.valorUnitarioCentavos;
    const novoValorTotal = calcularTotalCentavos(novaQuantidade, novoValorUnitario);

    const updatePayload: Partial<MapaEntrega> = {
      ...dados,
      quantidadeViagens: novaQuantidade,
      valorUnitarioCentavos: novoValorUnitario,
      valorTotalCentavos: novoValorTotal,
      sincronizado: false,
      atualizadoEm: Date.now(),
    };

    if (dados.motorista) {
      updatePayload.motorista = dados.motorista.trim().toUpperCase();
    }

    await db.mapas.update(dados.id, updatePayload);
    await recalcularTotaisQuinzenaInterno(mapaAtual.quinzenaId);
  });

  agendarSincronizacaoSilenciosa();
}

/**
 * Exclusão lógica (soft-delete) de um Mapa.
 */
export async function excluirMapa(mapaId: string): Promise<void> {
  await db.transaction('rw', [db.mapas, db.quinzenas], async () => {
    const mapa = await db.mapas.get(mapaId);
    if (!mapa) return;

    await db.mapas.update(mapaId, {
      deletado: true,
      sincronizado: false,
      atualizadoEm: Date.now(),
    });

    await recalcularTotaisQuinzenaInterno(mapa.quinzenaId);
  });

  agendarSincronizacaoSilenciosa();
}

/**
 * Função interna para recalcular somatórios de uma quinzena dentro de uma transação.
 */
async function recalcularTotaisQuinzenaInterno(quinzenaId: string): Promise<void> {
  const mapasAtivos = await db.mapas
    .filter(m => m.quinzenaId === quinzenaId && !m.deletado)
    .toArray();

  const totalViagens = mapasAtivos.reduce((acc, m) => acc + m.quantidadeViagens, 0);
  const valorTotalCentavos = mapasAtivos.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

  await db.quinzenas.update(quinzenaId, {
    totalViagens,
    valorTotalCentavos,
    sincronizado: false,
    atualizadoEm: Date.now(),
  });
}

/**
 * Recalcula publicamente os totais de uma quinzena.
 */
export async function recalcularTotaisQuinzena(quinzenaId: string): Promise<void> {
  await db.transaction('rw', [db.mapas, db.quinzenas], async () => {
    await recalcularTotaisQuinzenaInterno(quinzenaId);
  });
}

/**
 * Busca os clientes mais frequentes para o seletor de 1 toque no formulário.
 */
export async function obterClientesFrequentes(limite: number = 24): Promise<CatalogoCliente[]> {
  const ativos = await db.catalogoClientes
    .filter(c => !c.deletado && c.pertenceAPipa !== false)
    .toArray();

  return ativos
    .sort((a, b) => (b.frequenciaUso || 0) - (a.frequenciaUso || 0))
    .slice(0, limite);
}
