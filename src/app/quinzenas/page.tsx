'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { MapaEntrega, StatusQuinzena, formatarMoeda } from '@/types/domain';
import { TabelaEspelhoFadel } from '@/components/TabelaEspelhoFadel';
import { AuditoriaConferenciaModal } from '@/components/AuditoriaConferenciaModal';
import { ModalEditarQuinzena } from '@/components/ModalEditarQuinzena';
import {
  gerarTextoFechamentoQuinzena,
  copiarParaAreaDeTransferencia,
  abrirNoWhatsApp,
} from '@/services/whatsappExporter';
import {
  recalcularTodasQuinzenas,
  excluirQuinzena,
} from '@/services/mapaService';
import {
  Calendar,
  Share2,
  ShieldCheck,
  Clock,
  Receipt,
  Copy,
  Check,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';

export default function QuinzenasPage() {
  const [quinzenaSelecionadaId, setQuinzenaSelecionadaId] = useState<string | null>(null);
  const [modalAuditoriaAberto, setModalAuditoriaAberto] = useState<boolean>(false);
  const [modalEditarQuinzenaAberto, setModalEditarQuinzenaAberto] = useState<boolean>(false);
  const [isCriandoNovaQuinzena, setIsCriandoNovaQuinzena] = useState<boolean>(false);
  const [mapaParaAuditar, setMapaParaAuditar] = useState<MapaEntrega | null>(null);
  const [copiadoTexto, setCopiadoTexto] = useState<boolean>(false);
  const [isSincronizando, setIsSincronizando] = useState<boolean>(false);

  useEffect(() => {
    recalcularTodasQuinzenas().catch(() => {});
  }, []);

  const todasQuinzenas = useLiveQuery(async () => {
    try {
      const [quinzenas, mapasAtivos] = await Promise.all([
        db.quinzenas.toArray(),
        db.mapas.filter(m => !m.deletado).toArray(),
      ]);

      const quinzenasComTotais = quinzenas.map(q => {
        const mapasDesta = mapasAtivos.filter(
          m => m.quinzenaId === q.id || (m.dataOperacao >= q.dataInicio && m.dataOperacao <= q.dataFim)
        );
        const totalViagens = mapasDesta.reduce((acc, m) => acc + m.quantidadeViagens, 0);
        const valorTotalCentavos = mapasDesta.reduce((acc, m) => acc + m.valorTotalCentavos, 0);
        return {
          ...q,
          totalViagens,
          valorTotalCentavos,
          quantidadeMapas: mapasDesta.length,
        };
      });

      return quinzenasComTotais.sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
    } catch {
      return [];
    }
  }, []);

  const quinzenaAtiva = todasQuinzenas?.find(q =>
    quinzenaSelecionadaId ? q.id === quinzenaSelecionadaId : true
  );

  const mapasQuinzena = useLiveQuery(async () => {
    if (!quinzenaAtiva) return [];
    try {
      const todosMapas = await db.mapas
        .filter(m => !m.deletado)
        .toArray();

      const filtrados = todosMapas.filter(m =>
        m.quinzenaId === quinzenaAtiva.id ||
        (m.dataOperacao >= quinzenaAtiva.dataInicio && m.dataOperacao <= quinzenaAtiva.dataFim)
      );

      for (const m of filtrados) {
        if (m.dataOperacao >= quinzenaAtiva.dataInicio && m.dataOperacao <= quinzenaAtiva.dataFim && m.quinzenaId !== quinzenaAtiva.id) {
          db.mapas.update(m.id, { quinzenaId: quinzenaAtiva.id, atualizadoEm: Date.now() }).catch(() => {});
        }
      }

      return filtrados.sort((a, b) => {
        if (a.dataOperacao !== b.dataOperacao) {
          return a.dataOperacao.localeCompare(b.dataOperacao);
        }
        return a.atualizadoEm - b.atualizadoEm;
      });
    } catch {
      return [];
    }
  }, [quinzenaAtiva?.id, quinzenaAtiva?.dataInicio, quinzenaAtiva?.dataFim, quinzenaAtiva?.atualizadoEm]);

  const totalViagensQuinzena = useMemo(() => {
    return (mapasQuinzena || []).reduce((acc, m) => acc + m.quantidadeViagens, 0);
  }, [mapasQuinzena]);

  const totalCentavosQuinzena = useMemo(() => {
    return (mapasQuinzena || []).reduce((acc, m) => acc + m.valorTotalCentavos, 0);
  }, [mapasQuinzena]);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleRecalcularManual = async () => {
    dispararVibracao(30);
    setIsSincronizando(true);
    try {
      await recalcularTodasQuinzenas();
    } finally {
      setTimeout(() => setIsSincronizando(false), 500);
    }
  };

  const handleExcluirQuinzena = async () => {
    if (!quinzenaAtiva) return;
    const confirmou = window.confirm(
      `Remover o período "${quinzenaAtiva.titulo}"? Os mapas permanecerão salvos.`
    );
    if (!confirmou) return;
    dispararVibracao(50);
    try {
      await excluirQuinzena(quinzenaAtiva.id);
      setQuinzenaSelecionadaId(null);
    } catch (err) {
      console.error('Erro ao excluir quinzena:', err);
    }
  };

  const handleAlterarStatus = async (novoStatus: StatusQuinzena) => {
    if (!quinzenaAtiva) return;
    dispararVibracao(30);
    try {
      await db.quinzenas.update(quinzenaAtiva.id, {
        status: novoStatus,
        sincronizado: false,
        atualizadoEm: Date.now(),
      });
    } catch (err) {
      console.error('Erro ao atualizar status da quinzena:', err);
    }
  };

  const handleExportarWhatsApp = () => {
    if (!quinzenaAtiva || !mapasQuinzena) return;
    dispararVibracao(35);
    const texto = gerarTextoFechamentoQuinzena(quinzenaAtiva, mapasQuinzena);
    abrirNoWhatsApp(texto);
  };

  const handleCopiarTexto = async () => {
    if (!quinzenaAtiva || !mapasQuinzena) return;
    dispararVibracao(35);
    const texto = gerarTextoFechamentoQuinzena(quinzenaAtiva, mapasQuinzena);
    const sucesso = await copiarParaAreaDeTransferencia(texto);
    if (sucesso) {
      setCopiadoTexto(true);
      setTimeout(() => setCopiadoTexto(false), 2500);
    }
  };

  return (
    <div className="space-y-4">
      {/* PAINEL DE SELEÇÃO E GESTÃO DA QUINZENA */}
      <section className="bg-[#141417] border border-zinc-800/90 p-4 rounded-2xl space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex-1">
            {todasQuinzenas && todasQuinzenas.length > 0 ? (
              <select
                value={quinzenaAtiva?.id || ''}
                onChange={e => {
                  dispararVibracao(20);
                  setQuinzenaSelecionadaId(e.target.value);
                }}
                className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none"
              >
                {todasQuinzenas.map(q => (
                  <option key={q.id} value={q.id}>
                    {q.titulo} — {q.totalViagens}v ({formatarMoeda(q.valorTotalCentavos)})
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-xs text-zinc-500 py-2">Nenhuma quinzena cadastrada</p>
            )}
          </div>

          {/* BOTÕES DE GESTÃO DO PERÍODO */}
          <div className="flex items-center gap-2 shrink-0">
            {quinzenaAtiva && (
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(25);
                  setIsCriandoNovaQuinzena(false);
                  setModalEditarQuinzenaAberto(true);
                }}
                className="flex-1 md:flex-initial px-3 py-2.5 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 rounded-xl text-xs font-semibold text-zinc-200 flex items-center justify-center gap-1.5 transition"
              >
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>Datas</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                dispararVibracao(25);
                setIsCriandoNovaQuinzena(true);
                setModalEditarQuinzenaAberto(true);
              }}
              className="flex-1 md:flex-initial px-3 py-2.5 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 rounded-xl text-xs font-semibold text-emerald-300 flex items-center justify-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>Nova Quinzena</span>
            </button>

            <button
              type="button"
              onClick={handleRecalcularManual}
              disabled={isSincronizando}
              title="Reconciliar mapas e totais"
              className="p-2.5 bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 rounded-xl text-zinc-300 transition"
            >
              <RefreshCw className={`w-4 h-4 ${isSincronizando ? 'animate-spin text-emerald-400' : ''}`} />
            </button>

            {todasQuinzenas && todasQuinzenas.length > 1 && quinzenaAtiva && (
              <button
                type="button"
                onClick={handleExcluirQuinzena}
                className="p-2.5 bg-zinc-800/90 hover:bg-rose-950/60 border border-zinc-700/80 hover:border-rose-800 rounded-xl text-zinc-400 hover:text-rose-300 transition"
                title="Excluir período"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* INTERVALO E STATUS INTEGRADOS */}
        {quinzenaAtiva && (
          <div className="pt-3 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-zinc-400 flex items-center gap-2">
              <span>Período:</span>
              <span className="font-mono text-zinc-200 font-semibold">
                {quinzenaAtiva.dataInicio.split('-').reverse().join('/')} até{' '}
                {quinzenaAtiva.dataFim.split('-').reverse().join('/')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#0E0E11] p-1 rounded-xl border border-zinc-800">
              <button
                type="button"
                onClick={() => handleAlterarStatus('aberta')}
                className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                  quinzenaAtiva.status === 'aberta'
                    ? 'bg-amber-500 text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Aberta</span>
              </button>

              <button
                type="button"
                onClick={() => handleAlterarStatus('conciliada')}
                className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                  quinzenaAtiva.status === 'conciliada'
                    ? 'bg-sky-500 text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Conciliada</span>
              </button>

              <button
                type="button"
                onClick={() => handleAlterarStatus('faturada')}
                className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                  quinzenaAtiva.status === 'faturada'
                    ? 'bg-emerald-500 text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Faturada</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* INDICADORES E AÇÕES DE FECHAMENTO */}
      {quinzenaAtiva && (
        <section className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[#141417] p-3.5 rounded-2xl border border-zinc-800/90">
              <span className="text-xs font-medium text-zinc-400">Valor a Receber</span>
              <div className="text-xl sm:text-2xl font-black text-emerald-400 font-mono mt-1">
                {formatarMoeda(totalCentavosQuinzena)}
              </div>
            </div>

            <div className="bg-[#141417] p-3.5 rounded-2xl border border-zinc-800/90">
              <span className="text-xs font-medium text-zinc-400">Total de Viagens</span>
              <div className="text-xl sm:text-2xl font-black text-amber-400 font-mono mt-1">
                {totalViagensQuinzena}{' '}
                <span className="text-xs font-normal text-zinc-400">viagens</span>
              </div>
            </div>

            <div className="bg-[#141417] p-3.5 rounded-2xl border border-zinc-800/90">
              <span className="text-xs font-medium text-zinc-400">Caminhões</span>
              <div className="text-xl sm:text-2xl font-black text-white font-mono mt-1">
                {(mapasQuinzena || []).length}{' '}
                <span className="text-xs font-normal text-zinc-400">mapas</span>
              </div>
            </div>

            <div className="bg-[#141417] p-3.5 rounded-2xl border border-zinc-800/90">
              <span className="text-xs font-medium text-zinc-400">Tarifa Padrão</span>
              <div className="text-xl sm:text-2xl font-black text-zinc-300 font-mono mt-1">
                R$ 52,50
              </div>
            </div>
          </div>

          {mapasQuinzena && mapasQuinzena.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(30);
                  setMapaParaAuditar(null);
                  setModalAuditoriaAberto(true);
                }}
                className="min-h-[48px] bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-black font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.98]"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Conferir Planilha Fadel</span>
              </button>

              <button
                type="button"
                onClick={handleExportarWhatsApp}
                className="min-h-[48px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.98]"
              >
                <Share2 className="w-4 h-4" />
                <span>Enviar Fechamento no WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={handleCopiarTexto}
                className="min-h-[48px] bg-[#141417] hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-semibold text-xs rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.98]"
              >
                {copiadoTexto ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Relatório Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-zinc-400" />
                    <span>Copiar Texto do Fechamento</span>
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      )}

      {/* TABELA ESPELHO FADEL */}
      {mapasQuinzena && (
        <TabelaEspelhoFadel
          mapas={mapasQuinzena}
          onSelecionarMapa={mapa => {
            setMapaParaAuditar(mapa);
            setModalAuditoriaAberto(true);
          }}
        />
      )}

      {/* MODAL DE EDIÇÃO OU CRIAÇÃO DE QUINZENA */}
      {modalEditarQuinzenaAberto && (
        <ModalEditarQuinzena
          quinzenaParaEditar={isCriandoNovaQuinzena ? null : quinzenaAtiva}
          aoFechar={() => setModalEditarQuinzenaAberto(false)}
          aoSalvarSucesso={qSalva => {
            setQuinzenaSelecionadaId(qSalva.id);
            setModalEditarQuinzenaAberto(false);
          }}
        />
      )}

      {/* MODAL DE AUDITORIA E CONFERÊNCIA */}
      {modalAuditoriaAberto && quinzenaAtiva && mapasQuinzena && (
        <AuditoriaConferenciaModal
          quinzena={quinzenaAtiva}
          mapas={mapasQuinzena}
          mapaPreSelecionado={mapaParaAuditar}
          aoFechar={() => {
            setModalAuditoriaAberto(false);
            setMapaParaAuditar(null);
          }}
        />
      )}
    </div>
  );
}
