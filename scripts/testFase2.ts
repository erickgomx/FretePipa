import 'fake-indexeddb/auto';
import { db } from '../src/db/localDb';
import {
  criarMapa,
  atualizarViagensMapa,
  obterOuCriarQuinzenaParaData,
} from '../src/services/mapaService';
import { formatarMoeda } from '../src/types/domain';

console.log('==================================================');
console.log('🔍 INICIANDO BATERIA DE TESTES DE ACEITE - FASE 2');
console.log('==================================================\n');

async function executarTestesFase2() {
  let falhas = 0;
  function assert(condicao: boolean, descricao: string) {
    if (condicao) {
      console.log(`✅ [PASS] ${descricao}`);
    } else {
      console.error(`❌ [FAIL] ${descricao}`);
      falhas++;
    }
  }

  // 1. Inicializa o banco local Dexie (com fake-indexeddb em ambiente Node)
  await db.open();
  await db.inicializarBanco();

  const clientesCount = await db.catalogoClientes.count();
  assert(clientesCount >= 23, `Catálogo de clientes populado no IndexedDB (${clientesCount} clientes)`);

  // 2. Lançamento do Mapa 1: Mapa 76466 - Diogo - 14 códigos - 8 viagens
  console.log('\n--- LANÇAMENTO DO MAPA 76466 (DIOGO) ---');
  const codigosMapa1 = [
    '8834', '4006', '69008', '2001', '75374',
    '66227', '60446', '64971', '75210', '1422',
    '65543', '82577', '8615', '8897'
  ];

  const mapa1 = await criarMapa({
    numeroMapa: '76466',
    motorista: 'diogo',
    dataOperacao: '2026-11-06',
    tipoCarga: 'retornavel',
    quantidadeViagens: 8,
    codigosClientes: codigosMapa1,
    observacoes: 'Descarregado no anel viário com transbordo completo',
  });

  assert(mapa1.numeroMapa === '76466', 'Número do Mapa 76466 gravado com sucesso');
  assert(mapa1.motorista === 'DIOGO', 'Nome do motorista transformado para DIOGO');
  assert(mapa1.codigosClientes.length === 14, `14 códigos gravados no mapa (obteve: ${mapa1.codigosClientes.length})`);
  assert(mapa1.quantidadeViagens === 8, '8 viagens registradas');
  assert(mapa1.valorTotalCentavos === 42000, `Valor total R$ 420,00 conferido (${formatarMoeda(mapa1.valorTotalCentavos)})`);

  // 3. Lançamento do Mapa 2: Mapa 76467 - Paulo - 7 códigos - 5 viagens
  console.log('\n--- LANÇAMENTO DO MAPA 76467 (PAULO) ---');
  const codigosMapa2 = ['78447', '6849', '7487', '4862', '5372', '60555', '54029'];

  const mapa2 = await criarMapa({
    numeroMapa: '76467',
    motorista: 'Paulo',
    dataOperacao: '2026-11-06',
    tipoCarga: 'retornavel',
    quantidadeViagens: 5,
    codigosClientes: codigosMapa2,
  });

  assert(mapa2.numeroMapa === '76467', 'Número do Mapa 76467 gravado com sucesso');
  assert(mapa2.motorista === 'PAULO', 'Nome do motorista transformado para PAULO');
  assert(mapa2.codigosClientes.length === 7, `7 códigos gravados no mapa (obteve: ${mapa2.codigosClientes.length})`);
  assert(mapa2.quantidadeViagens === 5, '5 viagens registradas');
  assert(mapa2.valorTotalCentavos === 26250, `Valor total R$ 262,50 conferido (${formatarMoeda(mapa2.valorTotalCentavos)})`);

  // 4. Verificação da Quinzena Aberta vinculada e recálculo automático
  console.log('\n--- RECALCULO AUTOMÁTICO DA QUINZENA VINCULADA ---');
  const quinzena = await db.quinzenas.get(mapa1.quinzenaId);
  assert(!!quinzena, 'Quinzena criada e associada aos dois mapas');
  assert(quinzena?.totalViagens === 13, `Total de 13 viagens acumuladas na quinzena (obteve: ${quinzena?.totalViagens})`);
  assert(quinzena?.valorTotalCentavos === 68250, `Valor total de R$ 682,50 na quinzena (${formatarMoeda(quinzena?.valorTotalCentavos || 0)})`);

  // 5. Teste do ajuste tátil rápido de viagens no cartão (ex: Paulo fez 6 viagens em vez de 5)
  console.log('\n--- AJUSTE RÁPIDO DE VIAGENS NO CARTÃO (STEPPER) ---');
  await atualizarViagensMapa(mapa2.id, 6);
  const mapa2Atualizado = await db.mapas.get(mapa2.id);
  assert(mapa2Atualizado?.quantidadeViagens === 6, 'Mapa 76467 atualizado para 6 viagens');
  assert(mapa2Atualizado?.valorTotalCentavos === 31500, `Novo valor R$ 315,00 conferido (${formatarMoeda(mapa2Atualizado?.valorTotalCentavos || 0)})`);

  const quinzenaAposAjuste = await db.quinzenas.get(mapa1.quinzenaId);
  assert(quinzenaAposAjuste?.totalViagens === 14, `Quinzena recalculada para 14 viagens (obteve: ${quinzenaAposAjuste?.totalViagens})`);
  assert(quinzenaAposAjuste?.valorTotalCentavos === 73500, `Quinzena recalculada para R$ 735,00 (${formatarMoeda(quinzenaAposAjuste?.valorTotalCentavos || 0)})`);

  // 6. Configuração do último motorista memorizado
  const cfgUltimoMotorista = await db.configuracoes.get('ultimoMotorista');
  assert(cfgUltimoMotorista?.valor === 'PAULO', 'Último motorista gravado nas configurações como PAULO');

  console.log('\n==================================================');
  if (falhas === 0) {
    console.log('🎉 CRITÉRIO DE ACEITE DA FASE 2 APROVADO COM SUCESSO!');
  } else {
    console.error(`🚨 ${falhas} TESTES FALHARAM!`);
    process.exit(1);
  }
  console.log('==================================================');
}

executarTestesFase2().catch(err => {
  console.error('Erro fatal no teste da Fase 2:', err);
  process.exit(1);
});
