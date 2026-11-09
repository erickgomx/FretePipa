'use client';

import React, { useState } from 'react';
import {
  MapaEntrega,
  formatarMoeda,
} from '@/types/domain';
import { excluirMapa } from '@/services/mapaService';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import {
  Truck,
  Calendar,
  Hash,
  Trash2,
  Edit3,
  Beer,
  Package,
  Layers,
  ChevronDown,
  ChevronUp,
  Users,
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
  // Inicialmente os clientes de cada mapa ficam ocultos
  const [mostrarClientes, setMostrarClientes] = useState<boolean>(false);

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
          {mapa.tipoCarga === 'mista' ? (
            <span className="flex items-center gap-1 bg-purple-950/60 border border-purple-700/50 text-purple-300 text-[11px] font-bold px-2 py-1 rounded-lg">
              <Layers className="w-3.5 h-3.5 text-purple-400" />
              Mista
            </span>
          ) : mapa.tipoCarga === 'retornavel' ? (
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
              title="Editar Viagens e Dados"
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

      {/* SEÇÃO RECOLHÍVEL DE CLIENTES DO MAPA (INICIALMENTE OCULTOS) */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => {
            dispararVibracao(25);
            setMostrarClientes(!mostrarClientes);
          }}
          className={`w-full py-2.5 px-3 rounded-xl border flex items-center justify-between text-xs font-bold transition active:scale-[0.99] ${
            mostrarClientes
              ? 'bg-[#1e1e24] border-zinc-700 text-white'
              : 'bg-[#121215] hover:bg-[#16161b] active:bg-[#1c1c22] border-[#27272A] text-zinc-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            <span>
              Clientes Atendidos em Pipa ({mapa.codigosClientes?.length || 0})
            </span>
            {mapa.pesoTotalPipaKg ? (
              <span className="text-[10px] text-zinc-500 font-mono font-normal">
                • {mapa.pesoTotalPipaKg.toLocaleString('pt-BR')} kg
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
            <span>{mostrarClientes ? 'Ocultar' : 'Ver todos'}</span>
            {mostrarClientes ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </div>
        </button>

        {/* LISTA EXPANSÍVEL (SÓ APARECE QUANDO O OPERADOR CLICAR PARA ABRIR) */}
        {mostrarClientes && (
          <div className="mt-2.5 pt-2 border-t border-zinc-800/80 animate-in fade-in duration-150">
            {mapa.codigosClientes && mapa.codigosClientes.length > 0 ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                {mapa.codigosClientes.map((codigo, idx) => {
                  const detalhe = mapa.clientesDetalhados?.find(d => d.codigo === codigo);
                  const nomeBar = (catalogoNomes && catalogoNomes[codigo]) || detalhe?.nome;
                  return (
                    <div
                      key={`${codigo}-${idx}`}
                      className="flex items-start gap-1.5 bg-[#121215] border border-[#27272A] p-2 rounded-xl"
                    >
                      <span className="font-mono font-bold text-amber-400 bg-amber-950/40 border border-amber-800/40 px-1.5 py-0.5 rounded text-[11px] shrink-0">
                        {codigo}
                      </span>
                      <span className="text-zinc-200 font-medium truncate leading-tight text-[11px] pt-0.5" title={nomeBar || `Cliente ${codigo}`}>
                        {nomeBar || `Cliente ${codigo}`}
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
          </div>
        )}

        {mapa.observacoes && (
          <div className="mt-2 text-[11px] text-zinc-400 bg-zinc-900/60 px-2.5 py-1.5 rounded-lg border border-zinc-800/80">
            <strong className="text-zinc-300">Obs:</strong> {mapa.observacoes}
          </div>
        )}
      </div>

      {/* RODAPÉ DO CARTÃO (TOTALIZADOR DESTACADO + BOTÃO EDITAR VIAGENS) */}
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

        {/* Botão de Edição Seguro */}
        {onEditar && (
          <button
            type="button"
            onClick={() => {
              dispararVibracao(35);
              onEditar(mapa);
            }}
            className="flex items-center gap-1.5 bg-zinc-800/90 hover:bg-zinc-700 active:bg-zinc-600 text-zinc-200 border border-zinc-700 font-bold text-xs px-3.5 py-2.5 rounded-xl transition active:scale-95 shadow-sm"
          >
            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
            <span>Editar Viagens</span>
          </button>
        )}
      </div>
    </article>
  );
}
