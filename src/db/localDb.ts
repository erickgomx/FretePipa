import Dexie, { type Table } from 'dexie';
import {
  MapaEntrega,
  Quinzena,
  CatalogoCliente,
  ConfiguracaoItem,
  TARIFA_PADRAO_CENTAVOS,
} from '@/types/domain';
import { CLIENTES_PIPA_SEED } from './seedClientesPipa';

export class FretePipaDatabase extends Dexie {
  quinzenas!: Table<Quinzena, string>;
  mapas!: Table<MapaEntrega, string>;
  catalogoClientes!: Table<CatalogoCliente, string>;
  configuracoes!: Table<ConfiguracaoItem, string>;

  constructor() {
    super('FretePipaDB');

    // Schema de tabelas e índices
    this.version(1).stores({
      quinzenas: 'id, dataInicio, dataFim, status, sincronizado, atualizadoEm',
      mapas: 'id, quinzenaId, numeroMapa, motorista, dataOperacao, sincronizado, deletado, atualizadoEm',
      catalogoClientes: 'codigo, nome, bairro, frequenciaUso',
      configuracoes: 'chave',
    });

    this.version(2).stores({
      quinzenas: 'id, dataInicio, dataFim, status, sincronizado, atualizadoEm',
      mapas: 'id, quinzenaId, numeroMapa, motorista, dataOperacao, sincronizado, deletado, atualizadoEm',
      catalogoClientes: 'codigo, nome, bairro, pertenceAPipa, sincronizado, deletado, frequenciaUso, atualizadoEm',
      configuracoes: 'chave',
    }).upgrade(tx => {
      return tx.table('catalogoClientes').toCollection().modify(cliente => {
        if (cliente.pertenceAPipa === undefined) cliente.pertenceAPipa = true;
        if (cliente.sincronizado === undefined) cliente.sincronizado = false;
        if (cliente.deletado === undefined) cliente.deletado = false;
      });
    });

    // Evento oficial do Dexie disparado apenas quando o banco é criado pela primeira vez
    this.on('populate', () => {
      const registrosIniciais: CatalogoCliente[] = CLIENTES_PIPA_SEED.map(c => ({
        ...c,
        pertenceAPipa: true,
        sincronizado: false,
        deletado: false,
        atualizadoEm: Date.now(),
      }));
      this.catalogoClientes.bulkAdd(registrosIniciais);
      this.configuracoes.bulkAdd([
        { chave: 'tarifaPadraoCentavos', valor: TARIFA_PADRAO_CENTAVOS, atualizadoEm: Date.now() },
        { chave: 'ultimoMotorista', valor: 'DIOGO', atualizadoEm: Date.now() },
      ]);
    });
  }

  /**
   * Inicialização assíncrona não-bloqueante em background.
   */
  async inicializarBanco(): Promise<void> {
    try {
      // 1. Blindagem assíncrona de armazenamento (sem bloquear queries)
      if (typeof window !== 'undefined' && navigator.storage && navigator.storage.persist) {
        navigator.storage.persisted().then(persistido => {
          if (!persistido) {
            navigator.storage.persist().catch(() => {});
          }
        }).catch(() => {});
      }

      // 2. Garante que se o banco já existia sem seed, insere
      const count = await this.catalogoClientes.count();
      if (count === 0) {
        const registrosIniciais: CatalogoCliente[] = CLIENTES_PIPA_SEED.map(c => ({
          ...c,
          pertenceAPipa: true,
          sincronizado: false,
          deletado: false,
          atualizadoEm: Date.now(),
        }));
        await this.catalogoClientes.bulkAdd(registrosIniciais);
      }

      // 3. Garante que a quinzena atual comece em 27/10/2026
      try {
        const { garantirQuinzenaAtualIniciaEm27Out } = await import('@/services/mapaService');
        await garantirQuinzenaAtualIniciaEm27Out();
      } catch (errQ) {
        console.warn('[Dexie] Falha ao ajustar quinzena para 27/10:', errQ);
      }
    } catch (erro) {
      console.warn('[Dexie] Inicialização em background não-crítica:', erro);
    }
  }
}

// Singleton para uso no Client-Side
export const db = new FretePipaDatabase();

// Dispara inicialização assíncrona leve no browser
if (typeof window !== 'undefined') {
  setTimeout(() => {
    db.inicializarBanco().catch(() => {});
  }, 100);
}
