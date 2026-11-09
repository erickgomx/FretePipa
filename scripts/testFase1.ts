import {
  formatarMoeda,
  calcularTotalCentavos,
  reaisParaCentavos,
  centavosParaReais,
  MapaEntregaSchema,
  QuinzenaSchema,
  TARIFA_PADRAO_CENTAVOS,
} from '../src/types/domain';
import {
  analisarPertenceAPipa,
  WHITELIST_PIPA,
  BLACKLIST_REGIONAL,
} from '../src/services/filtroPipaService';
import { CLIENTES_PIPA_SEED } from '../src/db/seedClientesPipa';

console.log('==================================================');
console.log('🔍 INICIANDO BATERIA DE TESTES DE ACEITE - FASE 1');
console.log('==================================================\n');

let falhas = 0;

function assert(condicao: boolean, descricao: string) {
  if (condicao) {
    console.log(`✅ [PASS] ${descricao}`);
  } else {
    console.error(`❌ [FAIL] ${descricao}`);
    falhas++;
  }
}

// 1. TESTES DE PRECISÃO FINANCEIRA EM CENTAVOS (SEM FLOATS BUGADOS)
console.log('--- 1. PRECISÃO MONETÁRIA E CÁLCULO DE FRETE ---');

const total90Viagens = calcularTotalCentavos(90, TARIFA_PADRAO_CENTAVOS);
assert(total90Viagens === 472500, `90 viagens * 5250 centavos = 472500 (obteve: ${total90Viagens})`);
const moeda90 = formatarMoeda(total90Viagens);
assert(moeda90.includes('4.725,00'), `Formatação de R$ 4.725,00 correta (obteve: ${moeda90})`);

const total8Viagens = calcularTotalCentavos(8, TARIFA_PADRAO_CENTAVOS);
assert(total8Viagens === 42000, `8 viagens * 5250 centavos = 42000 (obteve: ${total8Viagens})`);
assert(formatarMoeda(total8Viagens).includes('420,00'), `Formatação de R$ 420,00 correta`);

const total5Viagens = calcularTotalCentavos(5, TARIFA_PADRAO_CENTAVOS);
assert(total5Viagens === 26250, `5 viagens * 5250 centavos = 26250 (obteve: ${total5Viagens})`);
assert(formatarMoeda(total5Viagens).includes('262,50'), `Formatação de R$ 262,50 correta`);

assert(reaisParaCentavos(52.5) === 5250, 'Conversão 52.50 para centavos exata');
assert(centavosParaReais(5250) === 52.5, 'Conversão 5250 para reais exata');

// 2. TESTES DE GEOFENCING LÓGICO (FILTRO PIPA VS. REGIÃO)
console.log('\n--- 2. TESTES DE GEOFENCING TERRITORIAL (PIPA) ---');

// Testes Whitelist
const teste1 = analisarPertenceAPipa('Rua do Céu, 25', 'Pipa');
assert(teste1.pertenceAPipa === true, `Rua do Céu pertence a Pipa (${teste1.motivo})`);

const teste2 = analisarPertenceAPipa('Av. Baía dos Golfinhos, 744', 'Centro');
assert(teste2.pertenceAPipa === true, `Baía dos Golfinhos pertence a Pipa (${teste2.motivo})`);

const teste3 = analisarPertenceAPipa('Rua Albacora, 4', 'Praia da Pipa');
assert(teste3.pertenceAPipa === true, `Rua Albacora pertence a Pipa (${teste3.motivo})`);

const teste4 = analisarPertenceAPipa('Largo São Sebastião, 284', 'Praia da Pipa');
assert(teste4.pertenceAPipa === true, `Largo São Sebastião pertence a Pipa (${teste4.motivo})`);

const teste5 = analisarPertenceAPipa('Dos Bem-te-vis', 'Praia de Pipa');
assert(teste5.pertenceAPipa === true, `Dos Bem-te-vis pertence a Pipa (${teste5.motivo})`);

const teste6 = analisarPertenceAPipa('Rua da Cabeleira, 413', 'Pipa');
assert(teste6.pertenceAPipa === true, `Rua da Cabeleira pertence a Pipa (${teste6.motivo})`);

// Testes Blacklist
const testeBlacklist1 = analisarPertenceAPipa('Rua Principal', 'Goianinha');
assert(testeBlacklist1.pertenceAPipa === false, `Goianinha é segregado (${testeBlacklist1.motivo})`);

const testeBlacklist2 = analisarPertenceAPipa('Av. Beira Mar', 'Sibaúma');
assert(testeBlacklist2.pertenceAPipa === false, `Sibaúma é segregado (${testeBlacklist2.motivo})`);

const testeBlacklist3 = analisarPertenceAPipa('Comunidade Rural', 'Cabeceiras');
assert(testeBlacklist3.pertenceAPipa === false, `Cabeceiras é segregado (${testeBlacklist3.motivo})`);

const testeBlacklist4 = analisarPertenceAPipa('Estrada de Acesso', 'Munim');
assert(testeBlacklist4.pertenceAPipa === false, `Munim é segregado (${testeBlacklist4.motivo})`);

const testeBlacklist5 = analisarPertenceAPipa('Vila Operária', 'Piau');
assert(testeBlacklist5.pertenceAPipa === false, `Piau é segregado (${testeBlacklist5.motivo})`);

const testeBlacklist6 = analisarPertenceAPipa('Rua da Assembléia', 'Centro de Tibau');
assert(testeBlacklist6.pertenceAPipa === false, `Centro de Tibau (fora de Pipa) é segregado (${testeBlacklist6.motivo})`);

// 3. SEED INICIAL E SCHEMA
console.log('\n--- 3. SEED CLIENTES E CONTRATOS ZOD ---');
assert(CLIENTES_PIPA_SEED.length >= 23, `Seed de clientes possui ${CLIENTES_PIPA_SEED.length} registros`);

const mapaValido = MapaEntregaSchema.safeParse({
  id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  quinzenaId: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
  numeroMapa: '76466',
  motorista: 'diogo',
  dataOperacao: '2026-11-06',
  tipoCarga: 'retornavel',
  quantidadeViagens: 8,
  valorUnitarioCentavos: 5250,
  valorTotalCentavos: 42000,
  codigosClientes: ['8834', '4006', '69008'],
  sincronizado: false,
  deletado: false,
  atualizadoEm: Date.now(),
});

assert(mapaValido.success === true, 'MapaEntregaSchema validou com sucesso');
if (mapaValido.success) {
  assert(mapaValido.data.motorista === 'DIOGO', 'Transform de motorista para CAIXA ALTA funcional');
}

const quinzenaValida = QuinzenaSchema.safeParse({
  id: 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
  titulo: '1ª Quinzena Nov/2026 (01/11 a 15/11)',
  dataInicio: '2026-11-01',
  dataFim: '2026-11-15',
  status: 'aberta',
  totalViagens: 13,
  valorTotalCentavos: 68250,
  sincronizado: false,
  atualizadoEm: Date.now(),
});

assert(quinzenaValida.success === true, 'QuinzenaSchema validou com sucesso');

console.log('\n==================================================');
if (falhas === 0) {
  console.log('🎉 TODOS OS CRITÉRIOS DE ACEITE DA FASE 1 FORAM APROVADOS!');
} else {
  console.error(`🚨 ${falhas} TESTES FALHARAM!`);
  process.exit(1);
}
console.log('==================================================');
