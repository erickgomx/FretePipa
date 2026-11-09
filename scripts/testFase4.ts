import 'fake-indexeddb/auto';
import { db } from '../src/db/localDb';
import { analisarPertenceAPipa } from '../src/services/filtroPipaService';
import { criarMapa } from '../src/services/mapaService';
import { formatarMoeda } from '../src/types/domain';

console.log('==================================================');
console.log('🔍 INICIANDO BATERIA DE TESTES DE ACEITE - FASE 4');
console.log('==================================================\n');

async function executarTestesFase4() {
  let falhas = 0;
  function assert(condicao: boolean, descricao: string) {
    if (condicao) {
      console.log(`✅ [PASS] ${descricao}`);
    } else {
      console.error(`❌ [FAIL] ${descricao}`);
      falhas++;
    }
  }

  await db.open();
  await db.inicializarBanco();

  // 1. SIMULAÇÃO DO PAYLOAD BRUTO EXTRAÍDO DO PROMAX WEB CD NATAL
  console.log('--- 1. PROCESSAMENTO DE FOLHA PROMAX COM FILTRO GEOFENCING ---');
  const payloadSimuladoPromax = {
    numeroMapa: '76466',
    placaVeiculo: 'RNG8E45',
    dataFolha: '2026-11-06',
    pesoTotalFolhaKg: 4200,
    entregas: [
      {
        codigoCliente: '8834',
        nomeCliente: 'PR NA AREIA',
        endereco: 'Orla da Praia de Pipa',
        bairro: 'CENTRO',
        pesoKg: 650,
        temRetornavel: true,
      },
      {
        codigoCliente: '4006',
        nomeCliente: 'SUPREMO KEBAB',
        endereco: 'Rua Albacora, 4',
        bairro: 'PRAIA DA PIPA',
        pesoKg: 420,
        temRetornavel: true,
      },
      {
        codigoCliente: '78447',
        nomeCliente: 'TRIO RESTO GRILL',
        endereco: 'Rua do Céu, 25',
        bairro: 'PIPA',
        pesoKg: 580,
        temRetornavel: false,
      },
      {
        codigoCliente: '99001',
        nomeCliente: 'NOVO BISTRÔ DO MORRO',
        endereco: 'Rua do Morro, 88',
        bairro: 'PIPA',
        pesoKg: 310,
        temRetornavel: true,
      },
      // Entregas que estavam no caminhão mas NÃO são de Pipa (excluídas pelo filtro)
      {
        codigoCliente: '33001',
        nomeCliente: 'SUPERMERCADO GOIANINHA',
        endereco: 'Av. Ruy Barbosa, 100',
        bairro: 'GOIANINHA',
        pesoKg: 1200,
        temRetornavel: true,
      },
      {
        codigoCliente: '33002',
        nomeCliente: 'BARRACA DE SIBAÚMA',
        endereco: 'Beira Mar',
        bairro: 'SIBAUMA',
        pesoKg: 1040,
        temRetornavel: false,
      },
    ],
  };

  // 2. APLICAÇÃO DO GEOFENCING EM CADA ITEM EXTRAÍDO
  const entregasPipa = payloadSimuladoPromax.entregas.filter(ent => {
    const filtro = analisarPertenceAPipa(ent.endereco, ent.bairro);
    return filtro.pertenceAPipa;
  });

  const entregasForaPipa = payloadSimuladoPromax.entregas.filter(ent => {
    const filtro = analisarPertenceAPipa(ent.endereco, ent.bairro);
    return !filtro.pertenceAPipa;
  });

  assert(entregasPipa.length === 4, `Filtro identificou exatamente 4 clientes em Pipa (obteve: ${entregasPipa.length})`);
  assert(entregasForaPipa.length === 2, `Filtro segregou 2 clientes fora de Pipa (Goianinha e Sibaúma)`);

  const codigosPipa = entregasPipa.map(e => e.codigoCliente);
  assert(codigosPipa.includes('8834'), 'PR Na Areia incluído em Pipa');
  assert(codigosPipa.includes('4006'), 'Supremo Kebab incluído em Pipa');
  assert(codigosPipa.includes('78447'), 'Trio Restô Grill incluído em Pipa');
  assert(codigosPipa.includes('99001'), 'Novo Bistrô do Morro incluído em Pipa');

  // 3. SUGESTÃO DE CARGA E VIAGENS
  const temRetornavel = entregasPipa.some(e => e.temRetornavel);
  assert(temRetornavel === true, 'Detecção de carga retornável identificada com sucesso');

  const pesoPipaKg = entregasPipa.reduce((acc, e) => acc + e.pesoKg, 0);
  assert(pesoPipaKg === 1960, `Peso somado dos clientes de Pipa é 1.960 kg (obteve: ${pesoPipaKg})`);

  // 4. CRIAÇÃO DO MAPA DERIVADO DO OCR E ATUALIZAÇÃO DO CATÁLOGO
  console.log('\n--- 2. GRAVAÇÃO DO MAPA E APRENDIZADO DO CATÁLOGO ---');
  const mapaCriado = await criarMapa({
    numeroMapa: payloadSimuladoPromax.numeroMapa,
    motorista: 'DIOGO',
    dataOperacao: payloadSimuladoPromax.dataFolha,
    tipoCarga: 'retornavel',
    quantidadeViagens: 4,
    valorUnitarioCentavos: 5250,
    codigosClientes: codigosPipa,
    clientesDetalhados: entregasPipa.map(e => ({
      codigo: e.codigoCliente,
      nome: e.nomeCliente,
      endereco: e.endereco,
      bairro: e.bairro,
      pesoKg: e.pesoKg,
      temRetornavel: e.temRetornavel,
    })),
    pesoTotalPipaKg: pesoPipaKg,
    observacoes: 'Importado via OCR Promax Ambev',
  });

  assert(mapaCriado.numeroMapa === '76466', 'Mapa 76466 gravado com sucesso pós-OCR');
  assert(mapaCriado.quantidadeViagens === 4, '4 viagens gravadas');
  assert(mapaCriado.valorTotalCentavos === 21000, `Total R$ 210,00 conferido (${formatarMoeda(mapaCriado.valorTotalCentavos)})`);

  // Verifica se o novo cliente (99001 - Novo Bistrô do Morro) foi aprendido no catálogo local
  const clienteAprendido = await db.catalogoClientes.get('99001');
  assert(!!clienteAprendido, 'Novo cliente 99001 foi registrado e memorizado no catálogo local');
  assert(clienteAprendido?.nome === 'NOVO BISTRÔ DO MORRO', 'Nome do novo cliente salvo com precisão');

  console.log('\n==================================================');
  if (falhas === 0) {
    console.log('🎉 CRITÉRIO DE ACEITE DA FASE 4 APROVADO COM SUCESSO!');
  } else {
    console.error(`🚨 ${falhas} TESTES FALHARAM!`);
    process.exit(1);
  }
  console.log('==================================================');
}

executarTestesFase4().catch(err => {
  console.error('Erro fatal no teste da Fase 4:', err);
  process.exit(1);
});
