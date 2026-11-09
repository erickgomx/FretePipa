'use client';

import React, { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { CatalogoCliente } from '@/types/domain';
import { FormularioClienteModal } from '@/components/FormularioClienteModal';
import { sincronizarComNuvem, agendarSincronizacaoSilenciosa } from '@/services/syncEngine';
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
  Hash,
  X,
  AlertCircle,
} from 'lucide-react';

type FiltroStatus = 'todos' | 'pipa' | 'banidos';

export default function ClientesPage() {
  const [busca, setBusca] = useState<string>('');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todos');
  const [modalAberto, setModalAberto] = useState<boolean>(false);
  const [clienteEmEdicao, setClienteEmEdicao] = useState<CatalogoCliente | null>(null);
  const [isSincronizando, setIsSincronizando] = useState<boolean>(false);
  const [msgFeedback, setMsgFeedback] = useState<string | null>(null);

  // Consulta reativa de todos os clientes do catálogo Dexie
  const clientes = useLiveQuery(async () => {
    try {
      const todos = await db.catalogoClientes
        .filter(c => !c.deletado)
        .toArray();

      return todos.sort((a, b) => {
        // Primeiro os com maior frequência, depois alfabético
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

  // Filtragem e busca reativa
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
    dispararVibracao(35);
    setClienteEmEdicao(null);
    setModalAberto(true);
  };

  const handleEditar = (cliente: CatalogoCliente) => {
    dispararVibracao(30);
    setClienteEmEdicao(cliente);
    setModalAberto(true);
  };

  // Alterna rápido entre Pipa e Banido com 1 toque
  const handleAlternarStatusPipa = async (cliente: CatalogoCliente) => {
    const novoStatus = cliente.pertenceAPipa === false;
    dispararVibracao(45);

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

  // Excluir cliente do catálogo
  const handleExcluir = async (cliente: CatalogoCliente) => {
    const confirmou = window.confirm(
      `Deseja remover o cliente ${cliente.codigo} - ${cliente.nome} do catálogo?`
    );
    if (!confirmou) return;

    dispararVibracao(60);
    try {
      // Soft-delete para sincronizar exclusão com Neon se necessário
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

  // Sincronização manual imediata com o Neon Postgres
  const handleSincronizarManual = async () => {
    dispararVibracao(50);
    setIsSincronizando(true);
    setMsgFeedback('Sincronizando clientes com o Neon Postgres...');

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

  return (
    <div className="space-y-4 pb-20">
      {/* CABEÇALHO DA TELA DE CLIENTES */}
      <section className="bg-[#18181B] border border-[#27272A] p-4 rounded-3xl shadow-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-black text-white">Catálogo de Clientes</h1>
              <p className="text-[11px] text-zinc-400">
                Filtro manual de Pipa e controle contra duplicatas
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSincronizando}
            onClick={handleSincronizarManual}
            title="Sincronizar clientes com banco de dados Neon"
            className="p-2.5 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-zinc-300 hover:text-white rounded-xl border border-zinc-700 transition"
          >
            <RefreshCw className={`w-4 h-4 ${isSincronizando ? 'animate-spin text-emerald-400' : ''}`} />
          </button>
        </div>

        {/* FEEDBACK DE AÇÃO */}
        {msgFeedback && (
          <div className="bg-emerald-950/60 border border-emerald-800/80 p-2.5 rounded-xl text-xs text-emerald-300 font-medium flex items-center gap-2 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{msgFeedback}</span>
          </div>
        )}

        {/* TOTALIZADORES */}
        <div className="grid grid-cols-3 gap-2 text-center pt-1">
          <div className="bg-[#121215] border border-zinc-800 p-2.5 rounded-2xl">
            <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">
              Total
            </span>
            <span className="text-xl font-black text-white font-mono">{totalGeral}</span>
          </div>

          <div className="bg-emerald-950/20 border border-emerald-900/40 p-2.5 rounded-2xl">
            <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block">
              Em Pipa
            </span>
            <span className="text-xl font-black text-emerald-400 font-mono">{totalPipa}</span>
          </div>

          <div className="bg-rose-950/20 border border-rose-900/40 p-2.5 rounded-2xl">
            <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider block">
              Banidos
            </span>
            <span className="text-xl font-black text-rose-400 font-mono">{totalBanidos}</span>
          </div>
        </div>
      </section>

      {/* BARRA DE BUSCA E BOTÃO NOVO CLIENTE */}
      <section className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar por código, nome ou rua..."
            className="w-full min-h-[48px] bg-[#141417] border border-zinc-800 focus:border-emerald-500 rounded-2xl pl-10 pr-10 text-xs text-white placeholder-zinc-500 focus:outline-none transition"
          />
          {busca && (
            <button
              onClick={() => setBusca('')}
              className="absolute right-3 top-3.5 text-zinc-500 hover:text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleAbrirNovo}
          className="min-h-[48px] px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-black text-xs rounded-2xl flex items-center gap-1.5 shadow-lg shadow-emerald-950/40 transition shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Novo</span>
        </button>
      </section>

      {/* ABAS DE FILTRO */}
      <section className="flex items-center gap-1.5 bg-[#141417] p-1 rounded-2xl border border-zinc-800 text-xs font-bold">
        <button
          type="button"
          onClick={() => {
            dispararVibracao(20);
            setFiltroStatus('todos');
          }}
          className={`flex-1 py-2 rounded-xl transition ${
            filtroStatus === 'todos'
              ? 'bg-zinc-800 text-white shadow'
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
          className={`flex-1 py-2 rounded-xl transition ${
            filtroStatus === 'pipa'
              ? 'bg-emerald-950/70 border border-emerald-700/50 text-emerald-300 shadow'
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
          className={`flex-1 py-2 rounded-xl transition ${
            filtroStatus === 'banidos'
              ? 'bg-rose-950/70 border border-rose-700/50 text-rose-300 shadow'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Banidos ({totalBanidos})
        </button>
      </section>

      {/* LISTA DE CLIENTES */}
      <section className="space-y-2.5">
        {clientesFiltrados.length > 0 ? (
          clientesFiltrados.map(c => {
            const ehPipa = c.pertenceAPipa !== false;
            return (
              <div
                key={c.codigo}
                className={`bg-[#18181B] border rounded-2xl p-3.5 flex flex-col gap-2.5 transition shadow-sm ${
                  ehPipa ? 'border-[#27272A]' : 'border-rose-900/40 bg-rose-950/10'
                }`}
              >
                {/* LINHA 1: CÓDIGO, NOME E STATUS */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 overflow-hidden">
                    <div
                      className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                        ehPipa
                          ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                          : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
                      }`}
                    >
                      {ehPipa ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                    </div>

                    <div className="truncate">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-sm font-black text-amber-400 flex items-center">
                          <Hash className="w-3.5 h-3.5 text-zinc-500 inline" />
                          {c.codigo}
                        </span>
                        <span className="text-xs font-bold text-white truncate">{c.nome}</span>
                      </div>

                      <div className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 text-zinc-500 shrink-0" />
                        <span className="truncate">
                          {c.endereco ? `${c.endereco} • ${c.bairro}` : c.bairro}
                        </span>
                      </div>

                      {!ehPipa && c.motivoBanimento && (
                        <div className="text-[10px] text-rose-300 font-medium mt-1 bg-rose-950/60 px-2 py-0.5 rounded-md inline-block">
                          Motivo: {c.motivoBanimento}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* BADGE DE STATUS */}
                  <div className="shrink-0">
                    {ehPipa ? (
                      <span className="bg-emerald-950/70 border border-emerald-700/60 text-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                        PIPA
                      </span>
                    ) : (
                      <span className="bg-rose-950/80 border border-rose-800 text-rose-300 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider">
                        BANIDO
                      </span>
                    )}
                  </div>
                </div>

                {/* LINHA 2: BOTÕES DE AÇÃO RÁPIDA (ALTERAR / BANIR / EDITAR) */}
                <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAlternarStatusPipa(c)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      ehPipa
                        ? 'bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300'
                        : 'bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/60 text-emerald-300'
                    }`}
                  >
                    {ehPipa ? (
                      <>
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Banir da Rota</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Reativar em Pipa</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEditar(c)}
                      title="Editar dados do cliente"
                      className="p-1.5 bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white rounded-lg transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExcluir(c)}
                      title="Excluir do catálogo"
                      className="p-1.5 bg-zinc-800/80 hover:bg-rose-900/60 text-zinc-400 hover:text-rose-300 rounded-lg transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-3xl p-8 text-center space-y-2">
            <Users className="w-10 h-10 text-zinc-600 mx-auto" />
            <h3 className="text-sm font-bold text-white">Nenhum cliente encontrado</h3>
            <p className="text-xs text-zinc-400 max-w-xs mx-auto">
              {busca
                ? 'Nenhum resultado corresponde à sua pesquisa.'
                : 'Cadastre os pontos de venda ou importe do mapa da Ambev.'}
            </p>
          </div>
        )}
      </section>

      {/* MODAL DE CRIAÇÃO / EDIÇÃO */}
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
