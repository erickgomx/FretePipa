import 'fake-indexeddb/auto';
import { db } from '../src/db/localDb';
import {
  gerarTextoRelatorioDia,
  gerarTextoFechamentoQuinzena,
  gerarTextoContestacaoMapa,
} from '../src/services/whatsappExporter';
import { MapaEntrega, Quinzena, formatarMoeda } from '../src/types/domain';

console.log('==================================================');
console.log('🔍 INICIANDO BATERIA DE TESTES DE ACEITE - FASE 3');
console.log('==================================================\n');

async function executarTestesFase3() {
  let falhas = 0;
  function assert(condicao: boolean, descricao: string) {
    if (condicao) {
      console.log(`✅ [PASS] ${descricao}`);
    } else {
      console.error(`❌ [FAIL] ${descricao}`);
      falhas++;
    }
  }

  // DADOS DE TESTE REAIS DO CADERNO
  const codigos14 = [
    '8834', '4006', '69008', '2001', '75374',
    '66227', '60446', '64971', '75210', '1422',
    '65543', '82577', '8615', '8897'
  ];

  const mapa1: MapaEntrega = {
    id: 'a1111111-1111-4111-8111-111111111111',
    quinzenaId: 'q1111111-1111-4111-8111-111111111111',
    numeroMapa: '76466',
    motorista: 'DIOGO',
    dataOperacao: '2026-11-06',
    tipoCarga: 'retornavel',
    quantidadeViagens: 8,
    valorUnitarioCentavos: 5250,
    valorTotalCentavos: 42000,
    codigosClientes: codigos14,
    clientesDetalhados: [],
    sincronizado: false,
    deletado: false,
    atualizadoEm: Date.now(),
  };

  const mapa2: MapaEntrega = {
    id: 'a2222222-2222-4222-8222-222222222222',
    quinzenaId: 'q1111111-1111-4111-8111-111111111111',
    numeroMapa: '76467',
    motorista: 'PAULO',
    dataOperacao: '2026-11-06',
    tipoCarga: 'retornavel',
    quantidadeViagens: 5,
    valorUnitarioCentavos: 5250,
    valorTotalCentavos: 26250,
    codigosClientes: ['78447', '6849', '7487', '4862', '5372', '60555', '54029'],
    clientesDetalhados: [],
    sincronizado: false,
    deletado: false,
    atualizadoEm: Date.now(),
  };

  const quinzena: Quinzena = {
    id: 'q1111111-1111-4111-8111-111111111111',
    titulo: '1ª Quinzena Nov/2026 (01/11 a 15/11)',
    dataInicio: '2026-11-01',
    dataFim: '2026-11-15',
    status: 'aberta',
    totalViagens: 13,
    valorTotalCentavos: 68250,
    sincronizado: false,
    atualizadoEm: Date.now(),
  };

  // 1. TESTE DO FORMATO 1: RELATÓRIO DO DIA
  console.log('--- FORMATO 1: RELATÓRIO DO DIA (WHATSAPP) ---');
  const relatorioDia = gerarTextoRelatorioDia([mapa1, mapa2], '2026-11-06');
  assert(relatorioDia.includes('06/11/2026'), 'Relatório contém a data formatada');
  assert(relatorioDia.includes('76466') && relatorioDia.includes('DIOGO'), 'Relatório contém Mapa 76466 de Diogo');
  assert(relatorioDia.includes('76467') && relatorioDia.includes('PAULO'), 'Relatório contém Mapa 76467 de Paulo');
  assert(relatorioDia.includes('13 VIAGENS'), 'Relatório totaliza 13 viagens do dia');
  assert(relatorioDia.includes('682,50'), 'Relatório totaliza R$ 682,50');

  // 2. TESTE DO FORMATO 2: FECHAMENTO DA QUINZENA (ESPELHO FADEL)
  console.log('\n--- FORMATO 2: FECHAMENTO COMPLETO DA QUINZENA ---');
  const fechamento = gerarTextoFechamentoQuinzena(quinzena, [mapa1, mapa2]);
  assert(fechamento.includes('CONTROLE DE VIAGENS — FRETEIRO PIPA'), 'Cabeçalho oficial da planilha presente');
  assert(fechamento.includes('76466'), 'Contém linha do mapa 76466');
  assert(fechamento.includes('76467'), 'Contém linha do mapa 76467');
  assert(fechamento.includes('13 VIAGENS'), 'Total de viagens da quinzena bate com 13');
  assert(fechamento.includes('52,50'), 'Tarifa contratual R$ 52,50 discriminada');
  assert(fechamento.includes('682,50'), 'Valor total da nota fiscal de R$ 682,50');
  assert(fechamento.includes('DETALHAMENTO DE AUDITORIA'), 'Seção de auditoria com códigos presente no final');

  // 3. TESTE DO FORMATO 3: CONTESTAÇÃO INDIVIDUAL DE MAPA
  console.log('\n--- FORMATO 3: CONTESTAÇÃO DE DIVERGÊNCIA DE MAPA ---');
  // Cenário: Fadel colocou 6 viagens na planilha, mas foram 8 no transbordo real
  const contestacao = gerarTextoContestacaoMapa(mapa1, 6);
  assert(contestacao.includes('Mapa 76466'), 'Identifica o mapa divergente');
  assert(contestacao.includes('6 viagens'), 'Aponta o valor incorreto da planilha (6 viagens)');
  assert(contestacao.includes('8 viagens'), 'Aponta o valor real realizado (8 viagens)');
  assert(contestacao.includes('+2 viagens'), 'Calcula a diferença exata (+2 viagens)');
  assert(contestacao.includes('14 códigos'), 'Menciona a quantidade de clientes comprovados');
  assert(contestacao.includes('8834') && contestacao.includes('8897'), 'Inclui lista auditada de códigos');

  // 4. TESTE DE TRANSIÇÃO DE STATUS DA QUINZENA NO DEXIE
  console.log('\n--- TRANSIÇÃO DE STATUS DA QUINZENA NO BANCO LOCAL ---');
  await db.open();
  await db.quinzenas.put(quinzena);

  // Aberta -> Conciliada
  await db.quinzenas.update(quinzena.id, { status: 'conciliada' });
  const qConciliada = await db.quinzenas.get(quinzena.id);
  assert(qConciliada?.status === 'conciliada', 'Status atualizado para conciliada com sucesso');

  // Conciliada -> Faturada
  await db.quinzenas.update(quinzena.id, { status: 'faturada' });
  const qFaturada = await db.quinzenas.get(quinzena.id);
  assert(qFaturada?.status === 'faturada', 'Status atualizado para faturada (Nota Emitida/Pago)');

  console.log('\n==================================================');
  if (falhas === 0) {
    console.log('🎉 CRITÉRIO DE ACEITE DA FASE 3 APROVADO COM SUCESSO!');
  } else {
    console.error(`🚨 ${falhas} TESTES FALHARAM!`);
    process.exit(1);
  }
  console.log('==================================================');
}

executarTestesFase3().catch(err => {
  console.error('Erro fatal no teste da Fase 3:', err);
  process.exit(1);
});
