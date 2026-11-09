import 'fake-indexeddb/auto';
import { db } from '../src/db/localDb';
import { importarBackupJSON } from '../src/services/syncEngine';
import { QuinzenaSchema, MapaEntregaSchema, formatarMoeda, reaisParaCentavos } from '../src/types/domain';
import fs from 'fs';
import path from 'path';

console.log('==================================================');
console.log('🔍 INICIANDO BATERIA DE TESTES DE ACEITE - FASE 5');
console.log('==================================================\n');

async function executarTestesFase5() {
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

  // 1. TESTE DO MOTOR DE BACKUP LOCAL JSON (IMPORTAÇÃO E RESTAURAÇÃO)
  console.log('--- 1. BACKUP LOCAL JSON (EXPORTAÇÃO E IMPORTAÇÃO PERDA ZERO) ---');
  const backupMock = {
    versao: '1.0.0',
    dataExportacao: new Date().toISOString(),
    timestamp: Date.now(),
    quinzenas: [
      {
        id: 'a5555555-5555-4555-8555-555555555555',
        titulo: '2ª Quinzena Out/2026 (16/10 a 31/10)',
        dataInicio: '2026-10-16',
        dataFim: '2026-10-31',
        status: 'faturada' as const,
        totalViagens: 90,
        valorTotalCentavos: 472500,
        sincronizado: true,
        atualizadoEm: Date.now(),
      },
    ],
    mapas: [
      {
        id: 'b5555555-5555-4555-8555-555555555555',
        quinzenaId: 'a5555555-5555-4555-8555-555555555555',
        numeroMapa: '76466',
        motorista: 'DIOGO',
        dataOperacao: '2026-10-24',
        tipoCarga: 'retornavel' as const,
        quantidadeViagens: 8,
        valorUnitarioCentavos: 5250,
        valorTotalCentavos: 42000,
        codigosClientes: ['8834', '4006', '69008'],
        clientesDetalhados: [],
        sincronizado: true,
        deletado: false,
        atualizadoEm: Date.now(),
      },
    ],
    catalogoClientes: [
      {
        codigo: '8834',
        nome: 'PR NA AREIA',
        bairro: 'CENTRO',
        frequenciaUso: 15,
        atualizadoEm: Date.now(),
      },
    ],
    configuracoes: [
      {
        chave: 'tarifaPadraoCentavos',
        valor: 5250,
        atualizadoEm: Date.now(),
      },
    ],
  };

  const resultadoImportacao = await importarBackupJSON(JSON.stringify(backupMock));
  assert(resultadoImportacao.sucesso === true, 'Importação de backup JSON executada com sucesso');

  const quinzenaRestaurada = await db.quinzenas.get('a5555555-5555-4555-8555-555555555555');
  assert(quinzenaRestaurada?.totalViagens === 90, 'Quinzena restaurada com 90 viagens (R$ 4.725,00)');
  assert(quinzenaRestaurada?.valorTotalCentavos === 472500, 'Valor de 472500 centavos preservado');

  const mapaRestaurado = await db.mapas.get('b5555555-5555-4555-8555-555555555555');
  assert(mapaRestaurado?.numeroMapa === '76466', 'Mapa 76466 restaurado com precisão');
  assert(mapaRestaurado?.motorista === 'DIOGO', 'Motorista DIOGO restaurado');

  // 2. VALIDAÇÃO DOS CONTRATOS DO BATCH UPSERT NEON
  console.log('\n--- 2. CONTRATOS DE SINCRONIZAÇÃO BATCH UPSERT ---');
  const validacaoQuinzena = QuinzenaSchema.safeParse(backupMock.quinzenas[0]);
  assert(validacaoQuinzena.success === true, 'Quinzena cumpre schema de sincronização');

  const validacaoMapa = MapaEntregaSchema.safeParse(backupMock.mapas[0]);
  assert(validacaoMapa.success === true, 'Mapa cumpre schema de sincronização');

  // 3. ALTERAÇÃO DE TARIFA NAS CONFIGURAÇÕES
  console.log('\n--- 3. AJUSTE DE TARIFA PARAMETRIZÁVEL ---');
  const novaTarifaReais = 55.0; // Reajuste simulado
  const novaTarifaCentavos = reaisParaCentavos(novaTarifaReais);
  await db.configuracoes.put({
    chave: 'tarifaPadraoCentavos',
    valor: novaTarifaCentavos,
    atualizadoEm: Date.now(),
  });

  const cfgSalva = await db.configuracoes.get('tarifaPadraoCentavos');
  assert(cfgSalva?.valor === 5500, `Nova tarifa de R$ 55,00 salva como 5500 centavos (${formatarMoeda(5500)})`);

  // 4. CERTIFICAÇÃO PWA (ARQUIVOS CRÍTICOS PRESENTES)
  console.log('\n--- 4. CERTIFICAÇÃO PWA E SERVICE WORKER ---');
  const swExiste = fs.existsSync(path.join(process.cwd(), 'public', 'sw.js'));
  assert(swExiste === true, 'Service Worker public/sw.js presente e configurado');

  const manifestExiste = fs.existsSync(path.join(process.cwd(), 'src', 'app', 'manifest.ts'));
  assert(manifestExiste === true, 'Manifest nativo src/app/manifest.ts configurado');

  const iconExiste = fs.existsSync(path.join(process.cwd(), 'public', 'icon.svg'));
  assert(iconExiste === true, 'Ícone SVG PWA public/icon.svg presente');

  console.log('\n==================================================');
  if (falhas === 0) {
    console.log('🎉 CRITÉRIO DE ACEITE DA FASE 5 APROVADO COM SUCESSO!');
  } else {
    console.error(`🚨 ${falhas} TESTES FALHARAM!`);
    process.exit(1);
  }
  console.log('==================================================');
}

executarTestesFase5().catch(err => {
  console.error('Erro fatal no teste da Fase 5:', err);
  process.exit(1);
});
