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

export interface ProgressoSincronizacao {
  ativo: boolean;
  etapa: 'ocioso' | 'conectando' | 'enviando' | 'processando' | 'concluido' | 'erro';
  porcentagem: number;
  mensagem: string;
}

type OuvinteProgresso = (progresso: ProgressoSincronizacao) => void;
const ouvintes: Set<OuvinteProgresso> = new Set();

let estadoProgressoAtual: ProgressoSincronizacao = {
  ativo: false,
  etapa: 'ocioso',
  porcentagem: 0,
  mensagem: '',
};

export function obterProgressoAtual(): ProgressoSincronizacao {
  return estadoProgressoAtual;
}

export function assinarProgressoSincronizacao(ouvinte: OuvinteProgresso): () => void {
  ouvintes.add(ouvinte);
  ouvinte(estadoProgressoAtual);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

function notificarProgresso(novo: Partial<ProgressoSincronizacao>) {
  estadoProgressoAtual = { ...estadoProgressoAtual, ...novo };
  ouvintes.forEach(fn => fn(estadoProgressoAtual));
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
 * Obtém o PIN de acesso salvo localmente (IndexedDB ou localStorage) e mantém ambos sincronizados.
 */
export async function obterPinAcessoLocal(): Promise<string | undefined> {
  let pinDb: string | undefined;
  try {
    const pinCfg = await db.configuracoes.get('appPin');
    if (typeof pinCfg?.valor === 'string' && pinCfg.valor.trim()) {
      pinDb = pinCfg.valor.trim();
    }
  } catch {}

  let pinLs: string | undefined;
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem('fretepipa_pin');
    if (raw && raw.trim()) {
      pinLs = raw.trim();
    }
  }

  const pinFinal = pinDb || pinLs;
  if (pinFinal) {
    if (!pinDb) {
      db.configuracoes
        .put({ chave: 'appPin', valor: pinFinal, atualizadoEm: Date.now() })
        .catch(() => {});
    }
    if (!pinLs && typeof window !== 'undefined') {
      try {
        localStorage.setItem('fretepipa_pin', pinFinal);
      } catch {}
    }
  }

  return pinFinal;
}

/**
 * Envia todas as alterações locais pendentes para a nuvem Neon Postgres.
 * Timeout estendido para 45s com emissão de barra de progresso em tempo real.
 */
export async function sincronizarComNuvem(): Promise<ResultadoSincronizacao> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    return {
      sucesso: false,
      mensagem: 'Dispositivo offline. As alterações continuam salvas no celular.',
    };
  }

  notificarProgresso({
    ativo: true,
    etapa: 'conectando',
    porcentagem: 15,
    mensagem: 'Verificando conexão com Neon Postgres...',
  });

  let timerProgresso: NodeJS.Timeout | null = null;

  try {
    // 1. Coleta registros pendentes de envio
    const quinzenasPendentes = await db.quinzenas.filter(q => !q.sincronizado).toArray();
    const mapasPendentes = await db.mapas.filter(m => !m.sincronizado).toArray();
    const clientesPendentes = await db.catalogoClientes.filter(c => !c.sincronizado).toArray();

    const totalItens = quinzenasPendentes.length + mapasPendentes.length + clientesPendentes.length;

    if (totalItens === 0) {
      notificarProgresso({
        ativo: true,
        etapa: 'concluido',
        porcentagem: 100,
        mensagem: 'Tudo atualizado! Nenhum registro pendente.',
      });
      setTimeout(() => {
        notificarProgresso({ ativo: false, etapa: 'ocioso', porcentagem: 0, mensagem: '' });
      }, 1500);

      return {
        sucesso: true,
        mensagem: 'Tudo atualizado! Nenhum registro pendente de envio.',
      };
    }

    notificarProgresso({
      etapa: 'enviando',
      porcentagem: 35,
      mensagem: `Enviando ${totalItens} item(s) pendente(s)...`,
    });

    // 2. Busca PIN de segurança configurado
    const pin = await obterPinAcessoLocal();

    // Timeout expandido para 45 segundos para lidar com cold starts e rede oscilante
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    // Incremento gradual visual da barra enquanto aguarda o servidor Neon
    timerProgresso = setInterval(() => {
      if (estadoProgressoAtual.porcentagem < 85) {
        notificarProgresso({
          etapa: 'processando',
          porcentagem: Math.min(85, estadoProgressoAtual.porcentagem + 10),
          mensagem: 'Gravando alterações na nuvem Neon...',
        });
      }
    }, 1500);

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
    if (timerProgresso) clearInterval(timerProgresso);

    notificarProgresso({
      etapa: 'processando',
      porcentagem: 90,
      mensagem: 'Confirmando gravação local...',
    });

    const data = await res.json();
    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fretepipa:pin-invalido'));
      }
      throw new Error(data.erro || 'Falha na resposta do servidor.');
    }

    // Se a nuvem não tiver banco configurado, informa amigavelmente
    if (!data.configurado) {
      notificarProgresso({
        etapa: 'concluido',
        porcentagem: 100,
        mensagem: 'Dados salvos localmente.',
      });
      setTimeout(() => {
        notificarProgresso({ ativo: false, etapa: 'ocioso', porcentagem: 0, mensagem: '' });
      }, 1500);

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

    notificarProgresso({
      etapa: 'concluido',
      porcentagem: 100,
      mensagem: `Sincronizado com sucesso! (${totalItens} itens)`,
    });
    setTimeout(() => {
      notificarProgresso({ ativo: false, etapa: 'ocioso', porcentagem: 0, mensagem: '' });
    }, 2000);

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
    if (timerProgresso) clearInterval(timerProgresso);
    console.warn('[SyncEngine] Erro de sincronização:', err);

    const msgErro =
      err.name === 'AbortError'
        ? 'Conexão lenta (timeout de 45s). Seus dados continuam seguros no celular.'
        : err.message || 'Falha temporária de rede.';

    notificarProgresso({
      etapa: 'erro',
      porcentagem: 100,
      mensagem: msgErro,
    });
    setTimeout(() => {
      notificarProgresso({ ativo: false, etapa: 'ocioso', porcentagem: 0, mensagem: '' });
    }, 4000);

    return {
      sucesso: false,
      mensagem: msgErro,
    };
  }
}

/**
 * Restaura todos os dados da nuvem Neon Postgres para o aparelho local.
 * Timeout estendido para 45s com emissão de barra de progresso.
 */
export async function restaurarDadosDaNuvem(): Promise<ResultadoSincronizacao> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    return {
      sucesso: false,
      mensagem: 'Sem internet para restaurar dados da nuvem.',
    };
  }

  notificarProgresso({
    ativo: true,
    etapa: 'conectando',
    porcentagem: 20,
    mensagem: 'Buscando backup na nuvem Neon...',
  });

  try {
    const pin = await obterPinAcessoLocal();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    const res = await fetch('/api/sync', {
      method: 'GET',
      headers: {
        ...(pin ? { 'x-app-pin': pin } : {}),
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    notificarProgresso({
      etapa: 'processando',
      porcentagem: 65,
      mensagem: 'Baixando e mesclando dados...',
    });

    const data = await res.json();
    if (!res.ok || !data.sucesso) {
      if (res.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fretepipa:pin-invalido'));
      }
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
        if (!local) {
          await db.catalogoClientes.put({ ...c, sincronizado: true });
        } else {
          const maisNovo = c.atualizadoEm >= local.atualizadoEm ? c : local;
          const ehGenerico = (n?: string) =>
            !n || /^(CLIENTE|PDV)\s*\d*$/i.test(n.trim()) || /^PONTO DE VENDA$/i.test(n.trim());
          const nomeFinal =
            !ehGenerico(c.nome) && ehGenerico(local.nome)
              ? c.nome
              : !ehGenerico(local.nome) && ehGenerico(c.nome)
              ? local.nome
              : maisNovo.nome;
          await db.catalogoClientes.put({
            ...maisNovo,
            nome: nomeFinal,
            sincronizado: true,
          });
        }
      }
    });

    notificarProgresso({
      etapa: 'concluido',
      porcentagem: 100,
      mensagem: 'Dados restaurados com sucesso!',
    });
    setTimeout(() => {
      notificarProgresso({ ativo: false, etapa: 'ocioso', porcentagem: 0, mensagem: '' });
    }, 2000);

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
    const msgErro =
      err.name === 'AbortError'
        ? 'Conexão lenta (timeout de 45s). Tente novamente.'
        : err.message || 'Falha ao conectar à nuvem para restaurar.';

    notificarProgresso({
      etapa: 'erro',
      porcentagem: 100,
      mensagem: msgErro,
    });
    setTimeout(() => {
      notificarProgresso({ ativo: false, etapa: 'ocioso', porcentagem: 0, mensagem: '' });
    }, 3500);

    return {
      sucesso: false,
      mensagem: msgErro,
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
