'use client';

import React, { useState } from 'react';
import {
  MapaEntrega,
  formatarMoeda,
} from '@/types/domain';
import { atualizarViagensMapa, excluirMapa } from '@/services/mapaService';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import {
  Truck,
  Calendar,
  Hash,
  Minus,
  Plus,
  Trash2,
  Edit3,
  Beer,
  Package,
} from 'lucide-react';

interface MapaCardCadernoProps {
  mapa: MapaEntrega;
  onEditar?: (mapa: MapaEntrega) => void;
  posicaoNoDia?: number;
  totalNoDia?: number;
}

export function MapaCardCaderno({
  mapa,
  onEditar,
  posicaoNoDia,
  totalNoDia,
}: MapaCardCadernoProps) {
  const [isUpdating, setIsUpdating] = useState<boolean>(false);

  // Busca nomes dos estabelecimentos correspondentes aos códigos no catálogo local
  const catalogoNomes = useLiveQuery(async () => {
    const mapaNomes: Record<string, string> = {};
    if (!mapa.codigosClientes || mapa.codigosClientes.length === 0) return mapaNomes;

    const clientes = await db.catalogoClientes
      .where('codigo')
      .anyOf(mapa.codigosClientes)
      .toArray();

    for (const c of clientes) {
      mapaNomes[c.codigo] = c.nome;
    }
    return mapaNomes;
  }, [mapa.codigosClientes]);

  // Feedback tátil
  const dispararVibracao = (duracao: number = 40) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  // Ajuste rápido de viagens (+ / -) direto no card
  const handleAlterarViagens = async (delta: number) => {
    const novaQuantidade = mapa.quantidadeViagens + delta;
    if (novaQuantidade < 1 || isUpdating) return;

    dispararVibracao(50);
    setIsUpdating(true);
    try {
      await atualizarViagensMapa(mapa.id, novaQuantidade);
    } catch (err) {
      console.error('Erro ao ajustar viagens:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  // Exclusão com confirmação
  const handleExcluir = async () => {
    const confirmou = window.confirm(
      `Deseja realmente remover o Mapa ${mapa.numeroMapa} (${mapa.motorista}) do caderno?`
    );
    if (!confirmou) return;

    dispararVibracao(80);
    try {
      await excluirMapa(mapa.id);
    } catch (err) {
      console.error('Erro ao excluir mapa:', err);
    }
  };

  // Formatação de data amigável DD/MM/AAAA
  const formatarDataBR = (dataIso: string) => {
    if (!dataIso) return '';
    const partes = dataIso.split('-');
    if (partes.length === 3) {
      return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return dataIso;
  };

  return (
    <article className="bg-[#18181B] border border-[#27272A] rounded-2xl overflow-hidden shadow-lg transition-all duration-150 mb-4.5">
      {/* TOPO DO CARTÃO (CABEÇALHO MODELO CADERNO OPERACIONAL) */}
      <div className="bg-[#202025] px-3.5 py-3 border-b border-[#2B2B30] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 p-2 rounded-xl">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-400 font-semibold uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5 text-zinc-500" />
              <span>{formatarDataBR(mapa.dataOperacao)}</span>
              <span className="text-zinc-600">•</span>
              <span className="text-zinc-300 font-bold">{mapa.motorista}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 text-base font-black text-white tracking-tight">
                <Hash className="w-4 h-4 text-emerald-400" />
                <span>MAPA {mapa.numeroMapa}</span>
              </div>
              {totalNoDia !== undefined && totalNoDia > 1 && (
                <span className="bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider flex items-center gap-1">
                  <Truck className="w-3 h-3 text-amber-400" />
                  <span>Caminhão {posicaoNoDia || 1}/{totalNoDia}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Badges de Carga e Ações */}
        <div className="flex items-center gap-2">
          {mapa.tipoCarga === 'retornavel' ? (
            <span className="flex items-center gap-1 bg-amber-950/60 border border-amber-700/50 text-amber-300 text-[11px] font-bold px-2 py-1 rounded-lg">
              <Beer className="w-3.5 h-3.5 text-amber-400" />
              Retornável
            </span>
          ) : (
            <span className="flex items-center gap-1 bg-sky-950/60 border border-sky-700/50 text-sky-300 text-[11px] font-bold px-2 py-1 rounded-lg">
              <Package className="w-3.5 h-3.5 text-sky-400" />
              Descartável
            </span>
          )}

          {onEditar && (
            <button
              onClick={() => onEditar(mapa)}
              title="Editar Códigos e Dados"
              className="p-2 text-zinc-400 hover:text-white bg-zinc-800/80 active:bg-zinc-700 rounded-lg transition"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={handleExcluir}
            title="Excluir Mapa"
            className="p-2 text-zinc-400 hover:text-rose-400 bg-zinc-800/80 active:bg-rose-950/60 rounded-lg transition"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* CORPO DO CARTÃO (LISTA DOS CÓDIGOS EM DUAS COLUNAS DO CADERNO) */}
      <div className="p-3.5">
        <div className="flex items-center justify-between text-xs font-semibold text-zinc-400 mb-2">
          <span>CLIENTES ATENDIDOS EM PIPA ({mapa.codigosClientes?.length || 0})</span>
          {mapa.pesoTotalPipaKg ? (
            <span className="text-[11px] text-zinc-500 font-mono">
              Peso Pipa: {mapa.pesoTotalPipaKg.toLocaleString('pt-BR')} kg
            </span>
          ) : null}
        </div>

        {mapa.codigosClientes && mapa.codigosClientes.length > 0 ? (
          <div className="grid grid-cols-2 gap-2 text-xs">
            {mapa.codigosClientes.map((codigo, idx) => {
              const nomeBar = catalogoNomes ? catalogoNomes[codigo] : undefined;
              return (
                <div
                  key={`${codigo}-${idx}`}
                  className="flex items-start gap-1.5 bg-[#121215] border border-[#27272A] p-2 rounded-xl"
                >
                  <span className="font-mono font-bold text-amber-400 bg-amber-950/40 border border-amber-800/40 px-1.5 py-0.5 rounded text-[11px] shrink-0">
                    {codigo}
                  </span>
                  <span className="text-zinc-200 font-medium truncate leading-tight text-[11px] pt-0.5">
                    {nomeBar || 'Pipa Bar/Rest'}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-3 text-xs text-zinc-500 italic bg-zinc-900/40 rounded-xl border border-dashed border-zinc-800">
            Nenhum código de cliente anotado
          </div>
        )}

        {mapa.observacoes && (
          <div className="mt-2.5 text-[11px] text-zinc-400 bg-zinc-900/60 px-2.5 py-1.5 rounded-lg border border-zinc-800/80">
            <strong className="text-zinc-300">Obs:</strong> {mapa.observacoes}
          </div>
        )}
      </div>

      {/* RODAPÉ DO CARTÃO (TOTALIZADOR DESTACADO + STEPPER TÁTIL GIGANTE) */}
      <div className="bg-[#131316] border-t border-[#27272A] p-3 flex items-center justify-between gap-3">
        {/* Totalizador Financeiro */}
        <div>
          <div className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
            Total do Mapa
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-black text-amber-400 tracking-tight">
              {mapa.quantidadeViagens} {mapa.quantidadeViagens === 1 ? 'VIAGEM' : 'VIAGENS'}
            </span>
            <span className="text-sm font-bold text-emerald-400 font-mono">
              = {formatarMoeda(mapa.valorTotalCentavos)}
            </span>
          </div>
        </div>

        {/* Stepper Gigante [-] [+] com altura mínima e feedback tátil */}
        <div className="flex items-center gap-1.5 bg-[#202025] border border-zinc-700/60 rounded-xl p-1">
          <button
            type="button"
            disabled={mapa.quantidadeViagens <= 1 || isUpdating}
            onClick={() => handleAlterarViagens(-1)}
            aria-label="Diminuir uma viagem"
            className="w-12 h-12 flex items-center justify-center bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-lg transition-transform active:scale-90"
          >
            <Minus className="w-5 h-5 text-amber-300" />
          </button>

          <span className="w-9 text-center font-black text-lg text-white font-mono">
            {mapa.quantidadeViagens}
          </span>

          <button
            type="button"
            disabled={isUpdating}
            onClick={() => handleAlterarViagens(1)}
            aria-label="Aumentar uma viagem"
            className="w-12 h-12 flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 text-white font-bold rounded-lg transition-transform active:scale-90 shadow-md shadow-emerald-950/40"
          >
            <Plus className="w-5 h-5 text-white" />
          </button>
        </div>
      </div>
    </article>
  );
}
