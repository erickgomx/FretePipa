'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { Quinzena, StatusQuinzena, formatarMoeda } from '@/types/domain';
import {
  atualizarPeriodoQuinzena,
  criarQuinzenaCustomizada,
  gerarTituloQuinzena,
} from '@/services/mapaService';
import {
  X,
  Check,
  Clock,
  ShieldCheck,
  Receipt,
  Sparkles,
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

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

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
      setErro('Informe as datas de início e término.');
      return;
    }

    if (dataInicio > dataFim) {
      setErro('A data de início não pode ser posterior à data de término.');
      return;
    }

    dispararVibracao(40);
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#141417] border border-zinc-800 w-full max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            {isEdicao ? 'Editar Período da Quinzena' : 'Nova Quinzena'}
          </h2>
          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-800/80 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          {erro && (
            <div className="p-3 bg-rose-950/60 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium">
              {erro}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Data Início
              </label>
              <input
                type="date"
                required
                value={dataInicio}
                onChange={e => setDataInicio(e.target.value)}
                className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Data Término
              </label>
              <input
                type="date"
                required
                value={dataFim}
                onChange={e => setDataFim(e.target.value)}
                className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-zinc-300">
                Nome do Período
              </label>
              <button
                type="button"
                onClick={handleGerarTituloAutomatico}
                className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                <span>Gerar nome pelas datas</span>
              </button>
            </div>
            <input
              type="text"
              required
              value={titulo}
              onChange={e => setTitulo(e.target.value)}
              placeholder="Ex: Quinzena 27/10 a 10/11/2026"
              className="w-full bg-[#0E0E11] border border-zinc-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Status
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(20);
                  setStatus('aberta');
                }}
                className={`py-2 px-2 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 ${
                  status === 'aberta'
                    ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                    : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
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
                className={`py-2 px-2 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 ${
                  status === 'conciliada'
                    ? 'bg-sky-950/70 border-sky-500 text-sky-300'
                    : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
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
                className={`py-2 px-2 rounded-xl text-xs font-semibold border transition flex items-center justify-center gap-1.5 ${
                  status === 'faturada'
                    ? 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                    : 'bg-[#0E0E11] border-zinc-800 text-zinc-400'
                }`}
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                <span>Faturada</span>
              </button>
            </div>
          </div>

          {/* PREVISÃO DO PERÍODO */}
          <div className="bg-[#0E0E11] border border-zinc-800 p-3 rounded-xl grid grid-cols-3 gap-2 text-center">
            <div>
              <span className="block text-[10px] text-zinc-500 uppercase font-semibold">Mapas</span>
              <span className="text-sm font-bold text-white font-mono">{totaisSimulados.totalMapas}</span>
            </div>
            <div>
              <span className="block text-[10px] text-zinc-500 uppercase font-semibold">Viagens</span>
              <span className="text-sm font-bold text-amber-400 font-mono">{totaisSimulados.totalViagens}v</span>
            </div>
            <div>
              <span className="block text-[10px] text-zinc-500 uppercase font-semibold">Total</span>
              <span className="text-sm font-bold text-emerald-400 font-mono">
                {formatarMoeda(totaisSimulados.totalCentavos)}
              </span>
            </div>
          </div>
        </form>

        {/* RODAPÉ */}
        <div className="p-3 border-t border-zinc-800 bg-[#101013]">
          <button
            type="button"
            disabled={isSalvando}
            onClick={handleSubmit}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition"
          >
            <Check className="w-4 h-4" />
            <span>
              {isSalvando ? 'Salvando...' : isEdicao ? 'Salvar Datas' : 'Criar Quinzena'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
