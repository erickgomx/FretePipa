'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { Quinzena, StatusQuinzena, formatarMoeda } from '@/types/domain';
import {
  atualizarPeriodoQuinzena,
  criarQuinzenaCustomizada,
  gerarTituloQuinzena,
  formatarDataISO,
} from '@/services/mapaService';
import {
  X,
  Calendar,
  Check,
  CalendarRange,
  Clock,
  ShieldCheck,
  Receipt,
  Sparkles,
  Info,
  MapPin,
} from 'lucide-react';

interface ModalEditarQuinzenaProps {
  quinzenaParaEditar?: Quinzena | null;
  aoFechar: () => void;
  aoSalvarSucesso: (quinzena: Quinzena) => void;
}

export function ModalEditarQuinzena({
  quinzenaParaEditar,
  aoFechar,
  aoSalvarSucesso,
}: ModalEditarQuinzenaProps) {
  const isEdicao = Boolean(quinzenaParaEditar);

  const [dataInicio, setDataInicio] = useState<string>(
    quinzenaParaEditar?.dataInicio || '2026-10-27'
  );
  const [dataFim, setDataFim] = useState<string>(
    quinzenaParaEditar?.dataFim || '2026-11-10'
  );
  const [titulo, setTitulo] = useState<string>(
    quinzenaParaEditar?.titulo || 'Quinzena (27/10 a 10/11/2026)'
  );
  const [status, setStatus] = useState<StatusQuinzena>(
    quinzenaParaEditar?.status || 'aberta'
  );
  const [isSalvando, setIsSalvando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (quinzenaParaEditar) {
      setDataInicio(quinzenaParaEditar.dataInicio);
      setDataFim(quinzenaParaEditar.dataFim);
      setTitulo(quinzenaParaEditar.titulo);
      setStatus(quinzenaParaEditar.status);
    }
  }, [quinzenaParaEditar]);

  const dispararVibracao = (duracao: number = 35) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  // Simulação em tempo real dos mapas que se enquadram no período escolhido
  const mapasNoPeriodo = useLiveQuery(async () => {
    try {
      if (!dataInicio || !dataFim || dataInicio > dataFim) return [];
      return await db.mapas
        .filter(m => !m.deletado && m.dataOperacao >= dataInicio && m.dataOperacao <= dataFim)
        .toArray();
    } catch {
      return [];
    }
  }, [dataInicio, dataFim]);

  const totaisSimulados = useMemo(() => {
    if (!mapasNoPeriodo) return { totalMapas: 0, totalViagens: 0, totalCentavos: 0 };
    const totalMapas = mapasNoPeriodo.length;
    const totalViagens = mapasNoPeriodo.reduce((acc, m) => acc + m.quantidadeViagens, 0);
    const totalCentavos = mapasNoPeriodo.reduce((acc, m) => acc + m.valorTotalCentavos, 0);
    return { totalMapas, totalViagens, totalCentavos };
  }, [mapasNoPeriodo]);

  const handleGerarTituloAutomatico = () => {
    if (!dataInicio || !dataFim) return;
    dispararVibracao(20);
    setTitulo(gerarTituloQuinzena(dataInicio, dataFim));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro(null);

    if (!dataInicio || !dataFim) {
      setErro('Informe as datas de início e fim do período.');
      return;
    }

    if (dataInicio > dataFim) {
      setErro('A data de início não pode ser posterior à data de término.');
      return;
    }

    dispararVibracao(50);
    setIsSalvando(true);

    try {
      let resultado: Quinzena;
      if (isEdicao && quinzenaParaEditar) {
        resultado = await atualizarPeriodoQuinzena(quinzenaParaEditar.id, {
          dataInicio,
          dataFim,
          titulo: titulo.trim(),
          status,
        });
      } else {
        resultado = await criarQuinzenaCustomizada({
          dataInicio,
          dataFim,
          titulo: titulo.trim(),
          status,
        });
      }

      aoSalvarSucesso(resultado);
      aoFechar();
    } catch (err: any) {
      console.error('Erro ao salvar quinzena:', err);
      setErro(err.message || 'Falha ao salvar o período da quinzena.');
    } finally {
      setIsSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-[#18181B] border border-[#27272A] w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="bg-[#202025] px-4 py-3.5 border-b border-[#2B2B30] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 p-2 rounded-xl">
              <CalendarRange className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">
                {isEdicao ? 'Alterar Datas da Quinzena' : 'Nova Quinzena Customizada'}
              </h2>
              <p className="text-[11px] text-zinc-400 font-medium">
                Ajuste os dias de início e término das operações
              </p>
            </div>
          </div>

          <button
            onClick={aoFechar}
            className="p-2 text-zinc-400 hover:text-white bg-zinc-800 rounded-full transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO DO FORMULÁRIO */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          {erro && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium">
              {erro}
            </div>
          )}

          {/* DATAS DE INÍCIO E FIM */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
                Data Início
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-3.5 w-4 h-4 text-zinc-500" />
                <input
                  type="date"
                  required
                  value={dataInicio}
                  onChange={e => {
                    setDataInicio(e.target.value);
                  }}
                  className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl pl-9 pr-3 py-3 text-sm font-bold text-white focus:outline-none"
                />
              </div>
              <span className="block text-[10px] text-zinc-500 mt-1 pl-1">
                Ex: 2026-10-27 (27/10)
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
                Data Término
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-3.5 w-4 h-4 text-zinc-500" />
                <input
                  type="date"
                  required
                  value={dataFim}
                  onChange={e => {
                    setDataFim(e.target.value);
                  }}
                  className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl pl-9 pr-3 py-3 text-sm font-bold text-white focus:outline-none"
                />
              </div>
              <span className="block text-[10px] text-zinc-500 mt-1 pl-1">
                Ex: 2026-11-10 (10/11)
              </span>
            </div>
          </div>

          {/* TÍTULO / NOME DA QUINZENA COM ATALHO DE GERAÇÃO AUTOMÁTICA */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-zinc-300 uppercase tracking-wide">
                Título do Período
              </label>
              <button
                type="button"
                onClick={handleGerarTituloAutomatico}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                <span>Sugerir nome</span>
              </button>
            </div>
            <input
              type="text"
              required
              value={titulo}
              onChange={e => setTitulo(e.target.value)}
              placeholder="Ex: Quinzena 27/10 a 10/11/2026"
              className="w-full bg-[#101013] border border-[#2B2B30] focus:border-emerald-500 rounded-xl px-3.5 py-3 text-sm font-bold text-white focus:outline-none"
            />
          </div>

          {/* STATUS DO PERÍODO */}
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5 uppercase tracking-wide">
              Status do Período
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(20);
                  setStatus('aberta');
                }}
                className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  status === 'aberta'
                    ? 'bg-amber-950/70 border-amber-500 text-amber-300 ring-1 ring-amber-500'
                    : 'bg-[#101013] border-zinc-800 text-zinc-400'
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Aberta</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  dispararVibracao(20);
                  setStatus('conciliada');
                }}
                className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  status === 'conciliada'
                    ? 'bg-sky-950/70 border-sky-500 text-sky-300 ring-1 ring-sky-500'
                    : 'bg-[#101013] border-zinc-800 text-zinc-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                <span>Conciliada</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  dispararVibracao(20);
                  setStatus('faturada');
                }}
                className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                  status === 'faturada'
                    ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300 ring-1 ring-emerald-500'
                    : 'bg-[#101013] border-zinc-800 text-zinc-400'
                }`}
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                <span>Faturada</span>
              </button>
            </div>
          </div>

          {/* SIMULADOR EM TEMPO REAL DOS MAPAS INCLUÍDOS */}
          <div className="bg-[#121215] border border-zinc-800 p-3.5 rounded-2xl space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Info className="w-4 h-4 text-amber-400" />
              <span>Mapas que cairão neste período:</span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center pt-1">
              <div className="bg-zinc-900/80 p-2 rounded-xl border border-zinc-800">
                <span className="block text-[10px] text-zinc-400 uppercase font-bold">Mapas</span>
                <span className="text-base font-black text-white font-mono">
                  {totaisSimulados.totalMapas}
                </span>
              </div>
              <div className="bg-zinc-900/80 p-2 rounded-xl border border-zinc-800">
                <span className="block text-[10px] text-zinc-400 uppercase font-bold">Viagens</span>
                <span className="text-base font-black text-amber-400 font-mono">
                  {totaisSimulados.totalViagens}v
                </span>
              </div>
              <div className="bg-zinc-900/80 p-2 rounded-xl border border-zinc-800">
                <span className="block text-[10px] text-zinc-400 uppercase font-bold">Total Previsto</span>
                <span className="text-xs font-black text-emerald-400 font-mono block pt-1">
                  {formatarMoeda(totaisSimulados.totalCentavos)}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500 leading-relaxed pt-1">
              Ao salvar, o sistema atualizará o vínculo de todos os mapas cadastrados entre <strong>{dataInicio.split('-').reverse().join('/')}</strong> e <strong>{dataFim.split('-').reverse().join('/')}</strong> e recalculará os totais do período.
            </p>
          </div>
        </form>

        {/* RODAPÉ COM BOTÃO TÁTIL */}
        <div className="bg-[#202025] p-3 border-t border-[#2B2B30]">
          <button
            type="button"
            disabled={isSalvando}
            onClick={handleSubmit}
            className="w-full min-h-[56px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-base font-black rounded-2xl shadow-xl shadow-emerald-950/50 transition active:scale-[0.98]"
          >
            <Check className="w-5 h-5" />
            <span>
              {isSalvando
                ? 'ATUALIZANDO PERÍODO...'
                : isEdicao
                ? `SALVAR DATAS (${totaisSimulados.totalViagens}V • ${formatarMoeda(totaisSimulados.totalCentavos)})`
                : `CRIAR QUINZENA (${totaisSimulados.totalViagens}V • ${formatarMoeda(totaisSimulados.totalCentavos)})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
