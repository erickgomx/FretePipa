'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { Quinzena, MapaEntrega, StatusQuinzena, formatarMoeda } from '@/types/domain';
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
  CalendarRange,
  Calendar,
  Share2,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Receipt,
  Copy,
  Check,
  Plus,
  Edit3,
  RefreshCw,
  Trash2,
  Truck,
  TrendingUp,
} from 'lucide-react';

export default function QuinzenasPage() {
  const [quinzenaSelecionadaId, setQuinzenaSelecionadaId] = useState<string | null>(null);
  const [modalAuditoriaAberto, setModalAuditoriaAberto] = useState<boolean>(false);
  const [modalEditarQuinzenaAberto, setModalEditarQuinzenaAberto] = useState<boolean>(false);
  const [isCriandoNovaQuinzena, setIsCriandoNovaQuinzena] = useState<boolean>(false);
  const [mapaParaAuditar, setMapaParaAuditar] = useState<MapaEntrega | null>(null);
  const [copiadoTexto, setCopiadoTexto] = useState<boolean>(false);
  const [isSincronizando, setIsSincronizando] = useState<boolean>(false);

  // Reconciliação imediata na montagem para garantir zero divergência entre telas
  useEffect(() => {
    recalcularTodasQuinzenas().catch(() => {});
  }, []);

  // Carrega todas as quinzenas com totalizadores dinâmicos calculados a partir dos mapas ativos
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

  // Define quinzena ativa inicial
  const quinzenaAtiva = todasQuinzenas?.find(q =>
    quinzenaSelecionadaId ? q.id === quinzenaSelecionadaId : true
  );

  // Carrega mapas vinculados à quinzena ativa (por quinzenaId OU por data de operação no intervalo)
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

      // Re-associa quinzenaId em background para manter a integridade total do banco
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

  // Totais da quinzena ativa calculados estritamente dos mapas da quinzena (fonte única da verdade)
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

  // Recalcular e reconciliar manualmente todos os mapas e quinzenas
  const handleRecalcularManual = async () => {
    dispararVibracao(35);
    setIsSincronizando(true);
    try {
      await recalcularTodasQuinzenas();
    } finally {
      setTimeout(() => setIsSincronizando(false), 600);
    }
  };

  // Excluir quinzena duplicada ou obsoleta com redistribuição automática de mapas
  const handleExcluirQuinzena = async () => {
    if (!quinzenaAtiva) return;
    const confirmou = window.confirm(
      `Deseja realmente remover o período "${quinzenaAtiva.titulo}"? Os mapas vinculados permanecerão salvos e serão redistribuídos.`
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

  // Alteração de status da quinzena (aberta -> conciliada -> faturada)
  const handleAlterarStatus = async (novoStatus: StatusQuinzena) => {
    if (!quinzenaAtiva) return;
    dispararVibracao(40);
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

  // Exportar Fechamento Completo no WhatsApp
  const handleExportarWhatsApp = () => {
    if (!quinzenaAtiva || !mapasQuinzena) return;
    dispararVibracao(40);
    const texto = gerarTextoFechamentoQuinzena(quinzenaAtiva, mapasQuinzena);
    abrirNoWhatsApp(texto);
  };

  // Copiar Fechamento Completo
  const handleCopiarTexto = async () => {
    if (!quinzenaAtiva || !mapasQuinzena) return;
    dispararVibracao(40);
    const texto = gerarTextoFechamentoQuinzena(quinzenaAtiva, mapasQuinzena);
    const sucesso = await copiarParaAreaDeTransferencia(texto);
    if (sucesso) {
      setCopiadoTexto(true);
      setTimeout(() => setCopiadoTexto(false), 2500);
    }
  };

  return (
    <div className="space-y-4">
      {/* SELETOR DE QUINZENAS E GESTÃO DE DATAS */}
      <section className="bg-[#18181B] border border-[#27272A] p-3.5 rounded-2xl shadow-md">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-zinc-400 uppercase tracking-wide flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-emerald-400" />
            <span>Período Quinzenal</span>
          </label>
          {quinzenaAtiva && (
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${
                quinzenaAtiva.status === 'aberta'
                  ? 'bg-amber-950/60 text-amber-300 border border-amber-800'
                  : quinzenaAtiva.status === 'conciliada'
                  ? 'bg-sky-950/60 text-sky-300 border border-sky-800'
                  : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800'
              }`}
            >
              {quinzenaAtiva.status === 'aberta'
                ? 'Em Aberto'
                : quinzenaAtiva.status === 'conciliada'
                ? 'Conciliada'
                : 'Nota Emitida / Pago'}
            </span>
          )}
        </div>

        {todasQuinzenas && todasQuinzenas.length > 0 ? (
          <select
            value={quinzenaAtiva?.id || ''}
            onChange={e => {
              dispararVibracao(25);
              setQuinzenaSelecionadaId(e.target.value);
            }}
            className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3.5 py-3 text-sm font-bold text-white focus:outline-none"
          >
            {todasQuinzenas.map(q => (
              <option key={q.id} value={q.id}>
                {q.titulo} — {q.totalViagens}v ({formatarMoeda(q.valorTotalCentavos)})
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-zinc-500 italic">Nenhuma quinzena criada ainda</p>
        )}

        {/* BOTÕES DE AÇÃO DO PERÍODO: EDITAR DATAS, NOVA QUINZENA E EXCLUIR */}
        <div className="flex items-center gap-2 mt-2.5">
          {quinzenaAtiva && (
            <button
              type="button"
              onClick={() => {
                dispararVibracao(30);
                setIsCriandoNovaQuinzena(false);
                setModalEditarQuinzenaAberto(true);
              }}
              className="flex-1 min-h-[44px] bg-[#222228] hover:bg-[#2c2c33] active:bg-[#34343d] border border-zinc-700/80 rounded-xl text-xs font-bold text-amber-300 flex items-center justify-center gap-1.5 transition active:scale-95 shadow-sm"
            >
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>Editar Datas / Período</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              dispararVibracao(30);
              setIsCriandoNovaQuinzena(true);
              setModalEditarQuinzenaAberto(true);
            }}
            className="px-3.5 min-h-[44px] bg-emerald-600/20 hover:bg-emerald-600/30 active:bg-emerald-600/40 border border-emerald-500/40 rounded-xl text-xs font-bold text-emerald-300 flex items-center justify-center gap-1.5 transition active:scale-95"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>Nova Quinzena</span>
          </button>

          {todasQuinzenas && todasQuinzenas.length > 1 && quinzenaAtiva && (
            <button
              type="button"
              onClick={handleExcluirQuinzena}
              className="px-3 min-h-[44px] bg-rose-950/30 hover:bg-rose-950/50 border border-rose-900/50 rounded-xl text-xs font-bold text-rose-400 hover:text-rose-300 flex items-center justify-center gap-1 transition active:scale-95"
              title="Excluir este período duplicado ou obsoleto"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* INFORMAÇÃO DETALHADA DO INTERVALO ATIVO */}
        {quinzenaAtiva && (
          <div className="flex items-center justify-between text-[11px] text-zinc-400 mt-2.5 pt-2 border-t border-zinc-800/80 px-1">
            <span>Intervalo operacional:</span>
            <span className="font-mono text-white font-bold">
              {quinzenaAtiva.dataInicio.split('-').reverse().join('/')} até {quinzenaAtiva.dataFim.split('-').reverse().join('/')}
            </span>
          </div>
        )}

        {/* CONTROLE DE STATUS DA QUINZENA */}
        {quinzenaAtiva && (
          <div className="mt-3 pt-3 border-t border-zinc-800">
            <span className="block text-[11px] font-bold text-zinc-400 mb-1.5 uppercase">
              Mudar Status do Período:
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => handleAlterarStatus('aberta')}
                className={`py-2 px-1 text-center rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  quinzenaAtiva.status === 'aberta'
                    ? 'bg-amber-500 text-black shadow-md'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Aberta</span>
              </button>

              <button
                type="button"
                onClick={() => handleAlterarStatus('conciliada')}
                className={`py-2 px-1 text-center rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  quinzenaAtiva.status === 'conciliada'
                    ? 'bg-sky-500 text-black shadow-md'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Conciliada</span>
              </button>

              <button
                type="button"
                onClick={() => handleAlterarStatus('faturada')}
                className={`py-2 px-1 text-center rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  quinzenaAtiva.status === 'faturada'
                    ? 'bg-emerald-500 text-black shadow-md'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Faturada</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* CARD RESUMO EXECUTIVO DA QUINZENA (FONTE ÚNICA DA VERDADE) */}
      {quinzenaAtiva && (
        <section className="bg-[#18181B] border border-amber-900/40 bg-gradient-to-br from-[#18181B] to-amber-950/20 p-4 rounded-2xl shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-black uppercase text-amber-300 tracking-wider">
                Resumo Oficial da Quinzena
              </span>
            </div>
            <button
              type="button"
              onClick={handleRecalcularManual}
              disabled={isSincronizando}
              className="text-[11px] font-bold text-zinc-400 hover:text-white flex items-center gap-1.5 bg-[#121215] px-2.5 py-1.5 rounded-xl border border-zinc-800 transition active:scale-95"
              title="Reconcilia imediatamente todos os mapas e quinzenas com zero divergência"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isSincronizando ? 'animate-spin' : ''}`} />
              <span>{isSincronizando ? 'Reconciliando...' : 'Reconciliar Sincronia'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#101013] p-3 rounded-xl border border-zinc-800/90 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Total Viagens</span>
              <div className="text-2xl font-black text-amber-400 font-mono mt-1">
                {totalViagensQuinzena}{' '}
                <span className="text-xs font-semibold text-zinc-400">viagens</span>
              </div>
            </div>

            <div className="bg-[#101013] p-3 rounded-xl border border-zinc-800/90 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Valor a Receber</span>
              <div className="text-2xl font-black text-emerald-400 font-mono mt-1">
                {formatarMoeda(totalCentavosQuinzena)}
              </div>
            </div>

            <div className="bg-[#101013] p-3 rounded-xl border border-zinc-800/90 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Mapas / Caminhões</span>
              <div className="text-2xl font-black text-white font-mono mt-1">
                {(mapasQuinzena || []).length}{' '}
                <span className="text-xs font-semibold text-zinc-400">caminhões</span>
              </div>
            </div>

            <div className="bg-[#101013] p-3 rounded-xl border border-zinc-800/90 flex flex-col justify-between">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Tarifa Padrão</span>
              <div className="text-2xl font-black text-zinc-300 font-mono mt-1">
                R$ 52,50
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BOTÕES DE AÇÃO: CONFERÊNCIA FADEL E EXPORTAÇÃO WHATSAPP */}
      {quinzenaAtiva && mapasQuinzena && mapasQuinzena.length > 0 && (
        <section className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              dispararVibracao(35);
              setMapaParaAuditar(null);
              setModalAuditoriaAberto(true);
            }}
            className="min-h-[52px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 border border-zinc-700 text-amber-300 font-bold text-xs rounded-2xl flex items-center justify-center gap-1.5 transition active:scale-95 shadow-md"
          >
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>Conferir Planilha Fadel</span>
          </button>

          <button
            type="button"
            onClick={handleExportarWhatsApp}
            className="min-h-[52px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs rounded-2xl flex items-center justify-center gap-1.5 transition active:scale-95 shadow-md shadow-emerald-950/40"
          >
            <Share2 className="w-4 h-4" />
            <span>Exportar WhatsApp</span>
          </button>
        </section>
      )}

      {/* BOTÃO SECUNDÁRIO PARA COPIAR RELATÓRIO COMPLETO */}
      {quinzenaAtiva && mapasQuinzena && mapasQuinzena.length > 0 && (
        <button
          type="button"
          onClick={handleCopiarTexto}
          className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-[11px] font-semibold rounded-xl border border-zinc-800 flex items-center justify-center gap-1.5 transition"
        >
          {copiadoTexto ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Texto do Fechamento Copiado com Sucesso!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copiar Texto Completo do Fechamento</span>
            </>
          )}
        </button>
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
