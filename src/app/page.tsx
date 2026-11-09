'use client';

import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import { formatarDataISO } from '@/services/mapaService';
import { MapaCardCaderno } from '@/components/MapaCardCaderno';
import { FormularioMapaModal } from '@/components/FormularioMapaModal';
import { ScannerPromaxModal } from '@/components/ScannerPromaxModal';
import {
  Plus,
  BookOpen,
  CalendarDays,
  TrendingUp,
  Truck,
  Sparkles,
  Camera,
} from 'lucide-react';

export default function CadernoPage() {
  const [modalAberto, setModalAberto] = useState<boolean>(false);
  const [modalOcrAberto, setModalOcrAberto] = useState<boolean>(false);
  const [mapaEmEdicao, setMapaEmEdicao] = useState<MapaEntrega | null>(null);

  const hojeIso = formatarDataISO(new Date());

  // Consulta reativa de mapas ativos ordenados pela data e atualização decrescentes
  const mapas = useLiveQuery(async () => {
    try {
      const todos = await db.mapas
        .filter(m => !m.deletado)
        .toArray();

      return todos.sort((a, b) => {
        if (b.dataOperacao !== a.dataOperacao) {
          return b.dataOperacao.localeCompare(a.dataOperacao);
        }
        return b.atualizadoEm - a.atualizadoEm;
      });
    } catch {
      return [];
    }
  }, []);

  // Consulta reativa dos acumulados de Hoje e da Quinzena Aberta
  const metricas = useLiveQuery(async () => {
    try {
      const mapasHoje = await db.mapas
        .filter(m => !m.deletado && m.dataOperacao === hojeIso)
        .toArray();

      const viagensHoje = mapasHoje.reduce((acc, m) => acc + m.quantidadeViagens, 0);
      const valorHojeCentavos = mapasHoje.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

      const quinzenaAberta = await db.quinzenas
        .filter(q => q.status === 'aberta' && hojeIso >= q.dataInicio && hojeIso <= q.dataFim)
        .first();

      return {
        viagensHoje,
        valorHojeCentavos,
        totalQuinzenaViagens: quinzenaAberta?.totalViagens || 0,
        totalQuinzenaCentavos: quinzenaAberta?.valorTotalCentavos || 0,
        tituloQuinzena: quinzenaAberta?.titulo || 'Quinzena Atual',
      };
    } catch {
      return {
        viagensHoje: 0,
        valorHojeCentavos: 0,
        totalQuinzenaViagens: 0,
        totalQuinzenaCentavos: 0,
        tituloQuinzena: 'Quinzena Atual',
      };
    }
  }, [hojeIso]);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleAbrirNovoMapa = () => {
    dispararVibracao(40);
    setMapaEmEdicao(null);
    setModalAberto(true);
  };

  const handleEditarMapa = (mapa: MapaEntrega) => {
    dispararVibracao(35);
    setMapaEmEdicao(mapa);
    setModalAberto(true);
  };

  return (
    <div className="space-y-4">
      {/* PAINEL RESUMO RÁPIDO DO TOPO (TOTALIZADORES OUTDOOR) */}
      <section className="grid grid-cols-2 gap-2.5">
        {/* Card 1: Viagens de Hoje */}
        <div className="bg-[#18181B] border border-[#27272A] p-3.5 rounded-2xl flex flex-col justify-between shadow-md">
          <div className="flex items-center gap-1.5 text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1">
            <CalendarDays className="w-3.5 h-3.5 text-emerald-400" />
            <span>Hoje</span>
          </div>
          <div>
            <div className="text-2xl font-black text-white font-mono leading-tight">
              {metricas?.viagensHoje || 0}{' '}
              <span className="text-xs font-semibold text-zinc-400">viagens</span>
            </div>
            <div className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
              {formatarMoeda(metricas?.valorHojeCentavos || 0)}
            </div>
          </div>
        </div>

        {/* Card 2: Acumulado da Quinzena Atual */}
        <div className="bg-[#18181B] border border-amber-900/40 p-3.5 rounded-2xl flex flex-col justify-between shadow-md bg-gradient-to-br from-[#18181B] to-amber-950/20">
          <div className="flex items-center gap-1.5 text-amber-300 text-xs font-bold uppercase tracking-wider mb-1 truncate">
            <TrendingUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Quinzena Aberta</span>
          </div>
          <div>
            <div className="text-2xl font-black text-amber-400 font-mono leading-tight">
              {metricas?.totalQuinzenaViagens || 0}{' '}
              <span className="text-xs font-semibold text-zinc-400">viagens</span>
            </div>
            <div className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
              {formatarMoeda(metricas?.totalQuinzenaCentavos || 0)}
            </div>
          </div>
        </div>
      </section>

      {/* BOTÕES DE AÇÃO: NOVO MAPA & ESCANEAR FOLHA OCR COM CORES DA MARCA */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={handleAbrirNovoMapa}
          className="min-h-[58px] bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2.5 shadow-xl shadow-emerald-950/60 transition active:scale-[0.98] border border-emerald-500/40"
        >
          <div className="bg-white/20 p-1.5 rounded-xl">
            <Plus className="w-5 h-5 text-white stroke-[3]" />
          </div>
          <span>+ NOVO MAPA MANUAL</span>
        </button>

        <button
          type="button"
          onClick={() => {
            dispararVibracao(40);
            setModalOcrAberto(true);
          }}
          className="min-h-[58px] bg-gradient-to-r from-[#EAB308] to-[#CA8A04] hover:from-[#FACC15] hover:to-[#EAB308] active:from-[#CA8A04] active:to-[#A16207] text-black font-black text-sm rounded-2xl flex items-center justify-center gap-2.5 shadow-xl shadow-amber-950/50 transition active:scale-[0.98] border border-[#FACC15]"
        >
          <div className="bg-black/15 p-1.5 rounded-xl">
            <Camera className="w-5 h-5 text-black stroke-[2.5]" />
          </div>
          <span>ESCANEAR FOLHA PROMAX</span>
        </button>
      </section>

      {/* TÍTULO DA SEÇÃO DIÁRIO OPERACIONAL */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-1.5 text-sm font-bold text-zinc-300">
          <BookOpen className="w-4 h-4 text-emerald-400" />
          <span>Caderno Operacional ({mapas?.length || 0})</span>
        </div>
        <span className="text-[11px] text-zinc-500 font-medium">
          Toque em [-] [+] para ajustar viagens
        </span>
      </div>

      {/* LISTA DE CARTÕES DO CADERNO */}
      {mapas && mapas.length > 0 ? (
        <div className="space-y-3 pb-6">
          {mapas.map(mapa => (
            <MapaCardCaderno
              key={mapa.id}
              mapa={mapa}
              onEditar={handleEditarMapa}
            />
          ))}
        </div>
      ) : (
        /* ESTADO VAZIO AMIGÁVEL */
        <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-3xl p-8 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-zinc-900 flex items-center justify-center text-zinc-500 border border-zinc-800">
            <Truck className="w-7 h-7 text-emerald-500" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Nenhum mapa registrado ainda</h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto leading-relaxed">
              Toque no botão verde acima para registrar o primeiro caminhão do dia em menos de 15 segundos.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAbrirNovoMapa}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-emerald-400 text-xs font-bold rounded-xl border border-zinc-700"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Cadastrar Mapa Expresso</span>
          </button>
        </div>
      )}

      {/* MODAL DE CRIAÇÃO / EDIÇÃO */}
      {modalAberto && (
        <FormularioMapaModal
          mapaParaEditar={mapaEmEdicao}
          aoFechar={() => setModalAberto(false)}
          aoSalvarSucesso={() => setModalAberto(false)}
        />
      )}

      {/* MODAL DE LEITURA INTELIGENTE OCR PROMAX */}
      {modalOcrAberto && (
        <ScannerPromaxModal
          aoFechar={() => setModalOcrAberto(false)}
          aoMapaCriado={() => setModalOcrAberto(false)}
        />
      )}
    </div>
  );
}
