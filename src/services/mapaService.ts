import {
  MapaEntrega,
  Quinzena,
  CatalogoCliente,
  calcularTotalCentavos,
  TARIFA_PADRAO_CENTAVOS,
  TipoCarga,
  StatusQuinzena,
  ClienteMapa,
} from '@/types/domain';
import { db } from '@/db/localDb';
import { agendarSincronizacaoSilenciosa } from '@/services/syncEngine';
import { escolherMelhorNomeCliente, ehNomeGenericoCliente } from '@/services/clienteMergeService';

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
 * Gera um título legível no padrão do FretePipa baseado nas datas de início e fim.
 * Ex: "2026-10-27" e "2026-11-10" -> "Quinzena 27/10 a 10/11/2026 (Nov)"
 */
export function gerarTituloQuinzena(dataInicio: string, dataFim: string): string {
  const pI = dataInicio.split('-');
  const pF = dataFim.split('-');
  if (pI.length !== 3 || pF.length !== 3) {
    return `Quinzena ${dataInicio} a ${dataFim}`;
  }
  const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const mesFimIndex = parseInt(pF[1], 10) - 1;
  const mesFimNome = meses[mesFimIndex] || pF[1];
  return `Quinzena ${pI[2]}/${pI[1]} a ${pF[2]}/${pF[1]}/${pF[0]} (${mesFimNome})`;
}

/**
 * Atualiza as datas de início e fim (e opcionalmente título e status) de uma quinzena.
 * Automaticamente re-associa todos os mapas ativos cuja data de operação esteja dentro do novo período
 * e recalcula instantaneamente os totais de viagens e valores financeiros.
 */
export async function atualizarPeriodoQuinzena(
  quinzenaId: string,
  novosDados: {
    dataInicio: string;
    dataFim: string;
    titulo?: string;
    status?: StatusQuinzena;
  }
): Promise<Quinzena> {
  const { dataInicio, dataFim } = novosDados;
  if (!dataInicio || !dataFim) {
    throw new Error('As datas de início e fim são obrigatórias.');
  }
  if (dataInicio > dataFim) {
    throw new Error('A data de início não pode ser posterior à data de término.');
  }

  const quinzenaAtualizada = await db.transaction('rw', [db.quinzenas, db.mapas], async () => {
    const quinzena = await db.quinzenas.get(quinzenaId);
    if (!quinzena) throw new Error('Quinzena não encontrada no banco local.');

    const titulo = novosDados.titulo?.trim() || gerarTituloQuinzena(dataInicio, dataFim);
    const status = novosDados.status || quinzena.status;

    // 1. Atualiza as datas da quinzena
    await db.quinzenas.update(quinzenaId, {
      dataInicio,
      dataFim,
      titulo,
      status,
      sincronizado: false,
      atualizadoEm: Date.now(),
    });

    // 2. Re-associa os mapas ativos:
    // Se o mapa estiver no intervalo de datas [dataInicio, dataFim], vincula a esta quinzena
    const todosMapasAtivos = await db.mapas.filter(m => !m.deletado).toArray();
    for (const m of todosMapasAtivos) {
      if (m.dataOperacao >= dataInicio && m.dataOperacao <= dataFim) {
        if (m.quinzenaId !== quinzenaId) {
          await db.mapas.update(m.id, {
            quinzenaId,
            sincronizado: false,
            atualizadoEm: Date.now(),
          });
        }
      }
    }

    // 3. Recalcula os totais desta quinzena
    await recalcularTotaisQuinzenaInterno(quinzenaId);

    const resultado = await db.quinzenas.get(quinzenaId);
    return resultado!;
  });

  await recalcularTodasQuinzenas();
  agendarSincronizacaoSilenciosa();
  return (await db.quinzenas.get(quinzenaId)) || quinzenaAtualizada;
}

/**
 * Criação manual de uma nova Quinzena customizada com intervalo de datas escolhido pelo usuário.
 */
export async function criarQuinzenaCustomizada(dados: {
  dataInicio: string;
  dataFim: string;
  titulo?: string;
  status?: StatusQuinzena;
}): Promise<Quinzena> {
  const { dataInicio, dataFim } = dados;
  if (!dataInicio || !dataFim) {
    throw new Error('As datas de início e fim são obrigatórias.');
  }
  if (dataInicio > dataFim) {
    throw new Error('A data de início não pode ser posterior à data de término.');
  }

  const titulo = dados.titulo?.trim() || gerarTituloQuinzena(dataInicio, dataFim);
  const novaQuinzena: Quinzena = {
    id: gerarUUID(),
    titulo,
    dataInicio,
    dataFim,
    status: dados.status || 'aberta',
    totalViagens: 0,
    valorTotalCentavos: 0,
    sincronizado: false,
    atualizadoEm: Date.now(),
  };

  await db.transaction('rw', [db.quinzenas, db.mapas], async () => {
    await db.quinzenas.add(novaQuinzena);

    // Re-associa mapas ativos que caem nesse intervalo
    const todosMapas = await db.mapas.filter(m => !m.deletado).toArray();
    for (const m of todosMapas) {
      if (m.dataOperacao >= dataInicio && m.dataOperacao <= dataFim) {
        await db.mapas.update(m.id, {
          quinzenaId: novaQuinzena.id,
          sincronizado: false,
          atualizadoEm: Date.now(),
        });
      }
    }
  });

  await recalcularTodasQuinzenas();
  agendarSincronizacaoSilenciosa();
  return (await db.quinzenas.get(novaQuinzena.id)) || novaQuinzena;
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

export const CAPACIDADE_KG_POR_VIAGEM = 900;

export interface EstimativaFretes {
  viagensSugeridas: number;
  viagensPorTipo: number;
  viagensPorPeso: number;
  pesoTotalKg: number;
  valorEstimadoCentavos: number;
  criterioPrincipal: 'peso' | 'tipo_carga';
  resumo: string;
}

/**
 * Calcula a estimativa de fretes (viagens e valor) considerando o tipo de carga
 * (mínimo 4v para retornável/mista e 2v para descartável) e o peso total em kg (~900 kg/viagem).
 */
export function calcularEstimativaFretes(
  tipoCarga: TipoCarga,
  pesoPipaKg?: number,
  valorUnitarioCentavos: number = TARIFA_PADRAO_CENTAVOS
): EstimativaFretes {
  const viagensPorTipo = tipoCarga === 'retornavel' || tipoCarga === 'mista' ? 4 : 2;
  const pesoTotalKg =
    typeof pesoPipaKg === 'number' && Number.isFinite(pesoPipaKg) && pesoPipaKg > 0
      ? Math.round(pesoPipaKg * 100) / 100
      : 0;
  const viagensPorPeso = pesoTotalKg > 0 ? Math.ceil(pesoTotalKg / CAPACIDADE_KG_POR_VIAGEM) : 0;
  const viagensSugeridas = Math.max(viagensPorTipo, viagensPorPeso);
  const valorEstimadoCentavos = calcularTotalCentavos(viagensSugeridas, valorUnitarioCentavos);
  const criterioPrincipal: 'peso' | 'tipo_carga' =
    viagensPorPeso > viagensPorTipo ? 'peso' : 'tipo_carga';

  const nomeTipo =
    tipoCarga === 'retornavel' ? 'Retornável' : tipoCarga === 'mista' ? 'Mista' : 'Descartável';

  const resumo =
    criterioPrincipal === 'peso'
      ? `${viagensSugeridas}v pelo peso (${Math.round(pesoTotalKg)} kg ÷ ${CAPACIDADE_KG_POR_VIAGEM} kg/v)`
      : pesoTotalKg > 0
      ? `${viagensSugeridas}v padrão ${nomeTipo} (${Math.round(pesoTotalKg)} kg)`
      : `${viagensSugeridas}v padrão ${nomeTipo}`;

  return {
    viagensSugeridas,
    viagensPorTipo,
    viagensPorPeso,
    pesoTotalKg,
    valorEstimadoCentavos,
    criterioPrincipal,
    resumo,
  };
}

/**
 * Sugere a quantidade inicial de viagens baseada no tipo de carga e peso.
 */
export function sugerirQuantidadeViagens(
  tipoCarga: TipoCarga,
  pesoPipaKg?: number
): number {
  return calcularEstimativaFretes(tipoCarga, pesoPipaKg).viagensSugeridas;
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

    // 3. Atualiza frequência e mescla nome/endereço real dos clientes conhecidos ou cadastra novos
    for (const codigo of novoMapa.codigosClientes) {
      const clienteExistente = await db.catalogoClientes.get(codigo);
      const detalhe = novoMapa.clientesDetalhados?.find(c => c.codigo === codigo);
      if (clienteExistente) {
        const nomeMelhorado = escolherMelhorNomeCliente(clienteExistente.nome, detalhe?.nome, codigo);
        const nomeMudou =
          ehNomeGenericoCliente(clienteExistente.nome) && !ehNomeGenericoCliente(nomeMelhorado);
        await db.catalogoClientes.update(codigo, {
          ...(nomeMudou ? { nome: nomeMelhorado } : {}),
          ...(detalhe?.endereco && !clienteExistente.endereco ? { endereco: detalhe.endereco } : {}),
          ...(detalhe?.bairro && (!clienteExistente.bairro || clienteExistente.bairro === 'PIPA')
            ? { bairro: detalhe.bairro }
            : {}),
          frequenciaUso: (clienteExistente.frequenciaUso || 0) + 1,
          ...(nomeMudou ? { sincronizado: false } : {}),
          atualizadoEm: Date.now(),
        });
      } else {
        await db.catalogoClientes.put({
          codigo,
          nome: escolherMelhorNomeCliente(undefined, detalhe?.nome, codigo),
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
  const quinzena = await db.quinzenas.get(quinzenaId);
  if (!quinzena) return;

  const todosMapas = await db.mapas.filter(m => !m.deletado).toArray();
  const mapasAtivos = todosMapas.filter(m =>
    m.quinzenaId === quinzenaId ||
    (m.dataOperacao >= quinzena.dataInicio && m.dataOperacao <= quinzena.dataFim)
  );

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
 * Reconcilia e recalcula todas as quinzenas do sistema diretamente a partir dos mapas ativos.
 * Garante que nunca haja divergência entre tabelas, seletores, resumos e exportações.
 */
export async function recalcularTodasQuinzenas(): Promise<void> {
  try {
    await db.transaction('rw', [db.mapas, db.quinzenas], async () => {
      const [quinzenas, todosMapas] = await Promise.all([
        db.quinzenas.toArray(),
        db.mapas.filter(m => !m.deletado).toArray(),
      ]);

      if (quinzenas.length === 0) return;

      // Ordena quinzenas por atualização mais recente para desempate
      const quinzenasOrdenadas = [...quinzenas].sort((a, b) => (b.atualizadoEm || 0) - (a.atualizadoEm || 0));

      // 1. Vincula cada mapa à quinzena correspondente por data de operação
      for (const m of todosMapas) {
        const compativeis = quinzenasOrdenadas.filter(
          q => m.dataOperacao >= q.dataInicio && m.dataOperacao <= q.dataFim
        );

        let quinzenaAlvo: Quinzena | undefined;

        if (compativeis.length === 1) {
          quinzenaAlvo = compativeis[0];
        } else if (compativeis.length > 1) {
          // Se já está vinculado a uma das compatíveis, mantém o vínculo
          const atualValida = compativeis.find(q => q.id === m.quinzenaId);
          if (atualValida) {
            quinzenaAlvo = atualValida;
          } else {
            // Prioriza quinzena aberta, depois a mais recente
            quinzenaAlvo = compativeis.find(q => q.status === 'aberta') || compativeis[0];
          }
        } else {
          // Nenhuma quinzena cobre a data exata do mapa: se pertence a uma existente, preserva
          const existente = quinzenas.find(q => q.id === m.quinzenaId);
          if (existente) {
            quinzenaAlvo = existente;
          }
        }

        if (quinzenaAlvo && m.quinzenaId !== quinzenaAlvo.id) {
          await db.mapas.update(m.id, {
            quinzenaId: quinzenaAlvo.id,
            atualizadoEm: Date.now(),
          });
          m.quinzenaId = quinzenaAlvo.id;
        }
      }

      // 2. Recalcula os totais de cada quinzena
      for (const q of quinzenas) {
        const mapasDesta = todosMapas.filter(m => m.quinzenaId === q.id);
        const totalViagens = mapasDesta.reduce((acc, m) => acc + m.quantidadeViagens, 0);
        const valorTotalCentavos = mapasDesta.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

        if (q.totalViagens !== totalViagens || q.valorTotalCentavos !== valorTotalCentavos) {
          await db.quinzenas.update(q.id, {
            totalViagens,
            valorTotalCentavos,
            atualizadoEm: Date.now(),
          });
        }
      }
    });
  } catch (err) {
    console.warn('[Quinzena] Erro ao recalcular todas as quinzenas:', err);
  }
}

/**
 * Exclui uma quinzena obsoleta ou duplicada com re-associação de mapas órfãos.
 */
export async function excluirQuinzena(quinzenaId: string): Promise<void> {
  await db.transaction('rw', [db.quinzenas, db.mapas], async () => {
    await db.quinzenas.delete(quinzenaId);
    const mapasOrfaos = await db.mapas.filter(m => m.quinzenaId === quinzenaId && !m.deletado).toArray();
    for (const m of mapasOrfaos) {
      const qNova = await obterOuCriarQuinzenaParaData(m.dataOperacao);
      await db.mapas.update(m.id, { quinzenaId: qNova.id, atualizadoEm: Date.now() });
    }
  });
  await recalcularTodasQuinzenas();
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
