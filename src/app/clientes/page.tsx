'use client';

import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { CatalogoCliente } from '@/types/domain';
import { FormularioClienteModal } from '@/components/FormularioClienteModal';
import { sincronizarComNuvem, agendarSincronizacaoSilenciosa } from '@/services/syncEngine';
import { analisarEMesclarBancoClientes } from '@/services/clienteMergeService';
import {
  Users,
  Search,
  Plus,
  ShieldCheck,
  ShieldAlert,
  Edit2,
  Trash2,
  RefreshCw,
  MapPin,
  X,
  AlertCircle,
  GitMerge,
} from 'lucide-react';

type FiltroStatus = 'todos' | 'pipa' | 'banidos';

export default function ClientesPage() {
  const [busca, setBusca] = useState<string>('');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todos');
  const [modalAberto, setModalAberto] = useState<boolean>(false);
  const [clienteEmEdicao, setClienteEmEdicao] = useState<CatalogoCliente | null>(null);
  const [isSincronizando, setIsSincronizando] = useState<boolean>(false);
  const [isMesclando, setIsMesclando] = useState<boolean>(false);
  const [msgFeedback, setMsgFeedback] = useState<string | null>(null);

  const clientes = useLiveQuery(async () => {
    try {
      const todos = await db.catalogoClientes
        .filter(c => !c.deletado)
        .toArray();

      return todos.sort((a, b) => {
        if (b.frequenciaUso !== a.frequenciaUso) {
          return (b.frequenciaUso || 0) - (a.frequenciaUso || 0);
        }
        return a.nome.localeCompare(b.nome);
      });
    } catch {
      return [];
    }
  }, []);

  const totalGeral = clientes?.length || 0;
  const totalPipa = clientes?.filter(c => c.pertenceAPipa !== false).length || 0;
  const totalBanidos = clientes?.filter(c => c.pertenceAPipa === false).length || 0;

  const clientesFiltrados = useMemo(() => {
    if (!clientes) return [];

    let lista = clientes;

    if (filtroStatus === 'pipa') {
      lista = lista.filter(c => c.pertenceAPipa !== false);
    } else if (filtroStatus === 'banidos') {
      lista = lista.filter(c => c.pertenceAPipa === false);
    }

    if (busca.trim()) {
      const termo = busca.trim().toLowerCase();
      lista = lista.filter(
        c =>
          c.codigo.toLowerCase().includes(termo) ||
          c.nome.toLowerCase().includes(termo) ||
          (c.endereco && c.endereco.toLowerCase().includes(termo)) ||
          (c.bairro && c.bairro.toLowerCase().includes(termo))
      );
    }

    return lista;
  }, [clientes, filtroStatus, busca]);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleAbrirNovo = () => {
    dispararVibracao(30);
    setClienteEmEdicao(null);
    setModalAberto(true);
  };

  const handleEditar = (cliente: CatalogoCliente) => {
    dispararVibracao(25);
    setClienteEmEdicao(cliente);
    setModalAberto(true);
  };

  const handleAlternarStatusPipa = async (cliente: CatalogoCliente) => {
    const novoStatus = cliente.pertenceAPipa === false;
    dispararVibracao(35);

    try {
      await db.catalogoClientes.update(cliente.codigo, {
        pertenceAPipa: novoStatus,
        motivoBanimento: novoStatus ? undefined : 'Banido manualmente no catálogo',
        sincronizado: false,
        atualizadoEm: Date.now(),
      });

      agendarSincronizacaoSilenciosa(500);

      setMsgFeedback(
        novoStatus
          ? `Cliente ${cliente.codigo} (${cliente.nome}) reativado para Pipa!`
          : `Cliente ${cliente.codigo} (${cliente.nome}) banido da rota de Pipa.`
      );
      setTimeout(() => setMsgFeedback(null), 3000);
    } catch (err: any) {
      console.error('Erro ao alternar status do cliente:', err);
    }
  };

  const handleExcluir = async (cliente: CatalogoCliente) => {
    const confirmou = window.confirm(
      `Remover o cliente ${cliente.codigo} - ${cliente.nome} do catálogo?`
    );
    if (!confirmou) return;

    dispararVibracao(50);
    try {
      await db.catalogoClientes.update(cliente.codigo, {
        deletado: true,
        sincronizado: false,
        atualizadoEm: Date.now(),
      });
      agendarSincronizacaoSilenciosa(500);
    } catch (err) {
      console.error('Erro ao excluir cliente:', err);
    }
  };

  const handleSincronizarManual = async () => {
    dispararVibracao(40);
    setIsSincronizando(true);
    setMsgFeedback('Sincronizando catálogo com a nuvem...');

    try {
      const res = await sincronizarComNuvem();
      setMsgFeedback(res.mensagem);
      setTimeout(() => setMsgFeedback(null), 4000);
    } catch (err: any) {
      setMsgFeedback(err.message || 'Falha ao sincronizar.');
      setTimeout(() => setMsgFeedback(null), 4000);
    } finally {
      setIsSincronizando(false);
    }
  };

  const handleMesclarELimparBase = async () => {
    dispararVibracao(40);
    setIsMesclando(true);
    setMsgFeedback('Analisando mapas anteriores e mesclando clientes...');

    try {
      const res = await analisarEMesclarBancoClientes();
      setMsgFeedback(
        `Base analisada (${res.totalAnalisados} clientes): ${res.nomesCorrigidos} nomes reais recuperados, ${res.novosAdicionados} adicionados e ${res.banidosRetroativos} fora de Pipa banidos.`
      );
      setTimeout(() => setMsgFeedback(null), 6000);
    } catch (err: any) {
      setMsgFeedback(err?.message || 'Erro ao analisar e mesclar base de clientes.');
      setTimeout(() => setMsgFeedback(null), 4000);
    } finally {
      setIsMesclando(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* CABEÇALHO E FILTROS RÁPIDOS */}
      <section className="bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-white">Catálogo de Clientes</h1>
            <p className="text-xs text-zinc-400">
              Gerencie os pontos de venda que entram no cálculo de Pipa
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isMesclando}
              onClick={handleMesclarELimparBase}
              title="Analisar mapas anteriores, mesclar nomes reais e banir clientes fora de Pipa"
              className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 rounded-xl border border-amber-500/40 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <GitMerge className={`w-3.5 h-3.5 ${isMesclando ? 'animate-pulse' : ''}`} />
              <span>{isMesclando ? 'Mesclando...' : 'Mesclar Base'}</span>
            </button>

            <button
              type="button"
              disabled={isSincronizando}
              onClick={handleSincronizarManual}
              title="Sincronizar clientes com a nuvem"
              className="px-3 py-2 bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 rounded-xl border border-zinc-700/80 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSincronizando ? 'animate-spin text-emerald-400' : ''}`} />
              <span>Sincronizar</span>
            </button>

            <button
              type="button"
              onClick={handleAbrirNovo}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Novo Cliente</span>
            </button>
          </div>
        </div>

        {msgFeedback && (
          <div className="bg-emerald-950/60 border border-emerald-800/80 p-2.5 rounded-xl text-xs text-emerald-300 font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{msgFeedback}</span>
          </div>
        )}

        {/* BUSCA E ABAS DE FILTRO */}
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
            <input
              type="text"
              value={busca}
              onChange={e => setBusca(e.target.value)}
              placeholder="Buscar por código, nome ou rua..."
              className="w-full h-10 bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl pl-10 pr-9 text-xs text-white placeholder-zinc-500 focus:outline-none transition"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className="absolute right-3 top-3 text-zinc-500 hover:text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-[#0E0E11] p-1 rounded-xl border border-zinc-800 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => {
                dispararVibracao(20);
                setFiltroStatus('todos');
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                filtroStatus === 'todos'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Todos ({totalGeral})
            </button>

            <button
              type="button"
              onClick={() => {
                dispararVibracao(20);
                setFiltroStatus('pipa');
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                filtroStatus === 'pipa'
                  ? 'bg-emerald-950/80 border border-emerald-700/50 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Em Pipa ({totalPipa})
            </button>

            <button
              type="button"
              onClick={() => {
                dispararVibracao(20);
                setFiltroStatus('banidos');
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                filtroStatus === 'banidos'
                  ? 'bg-rose-950/80 border border-rose-700/50 text-rose-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Banidos ({totalBanidos})
            </button>
          </div>
        </div>
      </section>

      {/* GRADE DE CLIENTES */}
      {clientesFiltrados.length > 0 ? (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {clientesFiltrados.map(c => {
            const ehPipa = c.pertenceAPipa !== false;
            return (
              <div
                key={c.codigo}
                className={`bg-[#141417] border rounded-2xl p-3.5 flex flex-col justify-between gap-3 transition ${
                  ehPipa ? 'border-zinc-800/90' : 'border-rose-900/40 bg-rose-950/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-black text-amber-400 bg-amber-950/40 border border-amber-800/40 px-1.5 py-0.5 rounded">
                        #{c.codigo}
                      </span>
                      <span className="text-xs font-bold text-white truncate" title={c.nome}>
                        {c.nome}
                      </span>
                    </div>

                    <div className="text-[11px] text-zinc-400 flex items-center gap-1 mt-1.5 truncate">
                      <MapPin className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="truncate">
                        {c.endereco ? `${c.endereco} • ${c.bairro}` : c.bairro}
                      </span>
                    </div>

                    {!ehPipa && c.motivoBanimento && (
                      <div className="text-[10px] text-rose-300 mt-1.5 bg-rose-950/50 px-2 py-0.5 rounded inline-block">
                        {c.motivoBanimento}
                      </div>
                    )}
                  </div>

                  <span
                    className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                      ehPipa
                        ? 'bg-emerald-950/60 border border-emerald-800/60 text-emerald-300'
                        : 'bg-rose-950/70 border border-rose-800/60 text-rose-300'
                    }`}
                  >
                    {ehPipa ? 'Pipa' : 'Banido'}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-zinc-800/70 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAlternarStatusPipa(c)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                      ehPipa
                        ? 'bg-zinc-800/80 hover:bg-rose-950/60 text-zinc-300 hover:text-rose-300'
                        : 'bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-800/60 text-emerald-300'
                    }`}
                  >
                    {ehPipa ? (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                        <span>Banir da Rota</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Reativar em Pipa</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEditar(c)}
                      title="Editar cliente"
                      className="p-1.5 bg-zinc-800/70 hover:bg-zinc-700 text-zinc-300 hover:text-white rounded-lg transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExcluir(c)}
                      title="Excluir cliente"
                      className="p-1.5 bg-zinc-800/70 hover:bg-rose-950/60 text-zinc-400 hover:text-rose-300 rounded-lg transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-2xl p-8 text-center space-y-2">
          <Users className="w-8 h-8 text-zinc-600 mx-auto" />
          <h3 className="text-sm font-bold text-white">Nenhum cliente encontrado</h3>
          <p className="text-xs text-zinc-400 max-w-xs mx-auto">
            {busca
              ? 'Nenhum resultado corresponde à sua pesquisa.'
              : 'Cadastre os pontos de venda ou escaneie uma folha da Ambev.'}
          </p>
        </div>
      )}

      {modalAberto && (
        <FormularioClienteModal
          clienteParaEditar={clienteEmEdicao}
          aoFechar={() => setModalAberto(false)}
          aoSalvarSucesso={() => setModalAberto(false)}
        />
      )}
    </div>
  );
}
