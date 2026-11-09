import { db } from '@/db/localDb';
import { Quinzena, MapaEntrega, CatalogoCliente, ConfiguracaoItem } from '@/types/domain';

export interface ResultadoSincronizacao {
  sucesso: boolean;
  mensagem: string;
  enviados?: {
    quinzenas: number;
    mapas: number;
    clientes?: number;
  };
  recebidos?: {
    quinzenas: number;
    mapas: number;
    clientes?: number;
  };
}

export interface BackupCompletoFretePipa {
  versao: string;
  dataExportacao: string;
  timestamp: number;
  quinzenas: Quinzena[];
  mapas: MapaEntrega[];
  catalogoClientes: CatalogoCliente[];
  configuracoes: ConfiguracaoItem[];
}

let syncTimeoutId: NodeJS.Timeout | null = null;

/**
 * Dispara sincronização silenciosa com debounce para evitar requisições repetidas.
 */
export function agendarSincronizacaoSilenciosa(delayMs: number = 3000): void {
  if (typeof window === 'undefined') return;

  if (syncTimeoutId) {
    clearTimeout(syncTimeoutId);
  }

  syncTimeoutId = setTimeout(() => {
    sincronizarComNuvem().catch(err => {
      console.warn('[SyncEngine] Sincronização em background falhou silenciosamente:', err);
    });
  }, delayMs);
}

/**
 * Envia todas as alterações locais pendentes para a nuvem Neon Postgres.
 */
export async function sincronizarComNuvem(): Promise<ResultadoSincronizacao> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    return {
      sucesso: false,
      mensagem: 'Dispositivo offline. As alterações continuam salvas no celular.',
    };
  }

  try {
    // 1. Coleta registros pendentes de envio
    const quinzenasPendentes = await db.quinzenas.filter(q => !q.sincronizado).toArray();
    const mapasPendentes = await db.mapas.filter(m => !m.sincronizado).toArray();
    const clientesPendentes = await db.catalogoClientes.filter(c => !c.sincronizado).toArray();

    if (quinzenasPendentes.length === 0 && mapasPendentes.length === 0 && clientesPendentes.length === 0) {
      return {
        sucesso: true,
        mensagem: 'Tudo atualizado! Nenhum registro pendente de envio.',
      };
    }

    // 2. Busca PIN de segurança configurado
    const pinCfg = await db.configuracoes.get('appPin');
    const pin = pinCfg?.valor as string | undefined;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(pin ? { 'x-app-pin': pin } : {}),
      },
      body: JSON.stringify({
        quinzenas: quinzenasPendentes,
        mapas: mapasPendentes,
        clientes: clientesPendentes,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.erro || 'Falha na resposta do servidor.');
    }

    // Se a nuvem não tiver banco configurado, informa amigavelmente
    if (!data.configurado) {
      return {
        sucesso: true,
        mensagem: data.mensagem || 'Dados salvos localmente.',
      };
    }

    // 3. Marca os registros locais como sincronizados
    await db.transaction('rw', [db.quinzenas, db.mapas, db.catalogoClientes], async () => {
      for (const q of quinzenasPendentes) {
        await db.quinzenas.update(q.id, { sincronizado: true });
      }
      for (const m of mapasPendentes) {
        await db.mapas.update(m.id, { sincronizado: true });
      }
      for (const c of clientesPendentes) {
        await db.catalogoClientes.update(c.codigo, { sincronizado: true });
      }
    });

    return {
      sucesso: true,
      mensagem: `Sincronizado com sucesso! (${mapasPendentes.length} mapas, ${clientesPendentes.length} clientes)`,
      enviados: {
        quinzenas: quinzenasPendentes.length,
        mapas: mapasPendentes.length,
        clientes: clientesPendentes.length,
      },
    };
  } catch (err: any) {
    console.warn('[SyncEngine] Erro de sincronização:', err);
    return {
      sucesso: false,
      mensagem: err.name === 'AbortError'
        ? 'Conexão lenta (timeout de 8s). Os dados permanecem seguros no celular.'
        : err.message || 'Falha temporária de rede.',
    };
  }
}

/**
 * Restaura todos os dados da nuvem Neon Postgres para o aparelho local.
 */
export async function restaurarDadosDaNuvem(): Promise<ResultadoSincronizacao> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    return {
      sucesso: false,
      mensagem: 'Sem internet para restaurar dados da nuvem.',
    };
  }

  try {
    const pinCfg = await db.configuracoes.get('appPin');
    const pin = pinCfg?.valor as string | undefined;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch('/api/sync', {
      method: 'GET',
      headers: {
        ...(pin ? { 'x-app-pin': pin } : {}),
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    const data = await res.json();
    if (!res.ok || !data.sucesso) {
      throw new Error(data.erro || data.mensagem || 'Falha ao buscar dados na nuvem.');
    }

    const { quinzenas, mapas, clientes } = data;

    // Merge idempotente no IndexedDB respeitando o maior atualizadoEm
    await db.transaction('rw', [db.quinzenas, db.mapas, db.catalogoClientes], async () => {
      for (const q of quinzenas || []) {
        const local = await db.quinzenas.get(q.id);
        if (!local || q.atualizadoEm >= local.atualizadoEm) {
          await db.quinzenas.put({ ...q, sincronizado: true });
        }
      }

      for (const m of mapas || []) {
        const local = await db.mapas.get(m.id);
        if (!local || m.atualizadoEm >= local.atualizadoEm) {
          await db.mapas.put({ ...m, sincronizado: true });
        }
      }

      for (const c of clientes || []) {
        const local = await db.catalogoClientes.get(c.codigo);
        if (!local || c.atualizadoEm >= local.atualizadoEm) {
          await db.catalogoClientes.put({ ...c, sincronizado: true });
        }
      }
    });

    return {
      sucesso: true,
      mensagem: `Restauração concluída! (${mapas?.length || 0} mapas, ${clientes?.length || 0} clientes)`,
      recebidos: {
        quinzenas: quinzenas?.length || 0,
        mapas: mapas?.length || 0,
        clientes: clientes?.length || 0,
      },
    };
  } catch (err: any) {
    console.error('[SyncEngine] Falha ao restaurar:', err);
    return {
      sucesso: false,
      mensagem: err.message || 'Falha ao conectar à nuvem para restaurar.',
    };
  }
}

/**
 * Exporta todo o banco local IndexedDB em arquivo .json baixável no celular.
 */
export async function exportarBackupJSON(): Promise<void> {
  const [quinzenas, mapas, catalogoClientes, configuracoes] = await Promise.all([
    db.quinzenas.toArray(),
    db.mapas.toArray(),
    db.catalogoClientes.toArray(),
    db.configuracoes.toArray(),
  ]);

  const backup: BackupCompletoFretePipa = {
    versao: '1.0.0',
    dataExportacao: new Date().toISOString(),
    timestamp: Date.now(),
    quinzenas,
    mapas,
    catalogoClientes,
    configuracoes,
  };

  const jsonStr = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const dataCurta = new Date().toISOString().split('T')[0];
  const a = document.createElement('a');
  a.href = url;
  a.download = `fretepipa-backup-${dataCurta}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Importa um arquivo JSON de backup para o IndexedDB local.
 */
export async function importarBackupJSON(conteudoJson: string): Promise<{ sucesso: boolean; mensagem: string }> {
  try {
    const backup: BackupCompletoFretePipa = JSON.parse(conteudoJson);

    if (!backup.quinzenas || !backup.mapas) {
      throw new Error('Arquivo de backup inválido ou incompatível.');
    }

    await db.transaction(
      'rw',
      [db.quinzenas, db.mapas, db.catalogoClientes, db.configuracoes],
      async () => {
        if (backup.quinzenas.length > 0) {
          await db.quinzenas.bulkPut(backup.quinzenas);
        }
        if (backup.mapas.length > 0) {
          await db.mapas.bulkPut(backup.mapas);
        }
        if (backup.catalogoClientes && backup.catalogoClientes.length > 0) {
          await db.catalogoClientes.bulkPut(backup.catalogoClientes);
        }
        if (backup.configuracoes && backup.configuracoes.length > 0) {
          await db.configuracoes.bulkPut(backup.configuracoes);
        }
      }
    );

    return {
      sucesso: true,
      mensagem: `Backup restaurado com sucesso! (${backup.mapas.length} mapas, ${backup.quinzenas.length} quinzenas carregadas)`,
    };
  } catch (err: any) {
    console.error('[SyncEngine] Erro ao importar backup:', err);
    return {
      sucesso: false,
      mensagem: err.message || 'Falha ao processar arquivo de backup.',
    };
  }
}
