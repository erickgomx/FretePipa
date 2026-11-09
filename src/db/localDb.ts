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

    // Seed e inicialização pós-criação
    this.on('ready', async () => {
      await this.inicializarBanco();
    });
  }

  /**
   * Garante a persistência de armazenamento e dados iniciais no IndexedDB.
   */
  async inicializarBanco(): Promise<void> {
    try {
      // 1. Blindagem contra limpeza do navegador (Storage Persistence API)
      if (typeof window !== 'undefined' && navigator.storage && navigator.storage.persist) {
        const persistido = await navigator.storage.persisted();
        if (!persistido) {
          const concedido = await navigator.storage.persist();
          if (concedido) {
            console.info('[Dexie] Persistência de armazenamento blindada com sucesso.');
          } else {
            console.warn('[Dexie] Navegador não concedeu persistência irrestrita.');
          }
        }
      }

      // 2. Seed inicial do Catálogo de Clientes de Pipa
      const countClientes = await this.catalogoClientes.count();
      if (countClientes === 0) {
        const registrosIniciais: CatalogoCliente[] = CLIENTES_PIPA_SEED.map(c => ({
          ...c,
          atualizadoEm: Date.now(),
        }));
        await this.catalogoClientes.bulkAdd(registrosIniciais);
        console.info(`[Dexie] Seed inicial: ${registrosIniciais.length} clientes de Pipa carregados.`);
      }

      // 3. Configurações padrão
      const tarifaExistente = await this.configuracoes.get('tarifaPadraoCentavos');
      if (!tarifaExistente) {
        await this.configuracoes.put({
          chave: 'tarifaPadraoCentavos',
          valor: TARIFA_PADRAO_CENTAVOS,
          atualizadoEm: Date.now(),
        });
      }

      const ultimoMotorista = await this.configuracoes.get('ultimoMotorista');
      if (!ultimoMotorista) {
        await this.configuracoes.put({
          chave: 'ultimoMotorista',
          valor: 'DIOGO',
          atualizadoEm: Date.now(),
        });
      }
    } catch (erro) {
      console.error('[Dexie] Erro durante inicialização do banco local:', erro);
    }
  }
}

// Singleton para uso no Client-Side
export const db = new FretePipaDatabase();
