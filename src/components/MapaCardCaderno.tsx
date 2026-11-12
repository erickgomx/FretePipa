'use client';

import React, { useState } from 'react';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import { excluirMapa } from '@/services/mapaService';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/localDb';
import {
  Trash2,
  Edit3,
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
  const [mostrarClientes, setMostrarClientes] = useState<boolean>(false);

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

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleExcluir = async () => {
    const confirmou = window.confirm(
      `Remover o Mapa ${mapa.numeroMapa} (${mapa.motorista})?`
    );
    if (!confirmou) return;

    dispararVibracao(60);
    try {
      await excluirMapa(mapa.id);
    } catch (err) {
      console.error('Erro ao excluir mapa:', err);
    }
  };

  const labelCarga =
    mapa.tipoCarga === 'mista'
      ? { texto: 'Mista', cor: 'text-purple-300 bg-purple-950/50 border-purple-800/50' }
      : mapa.tipoCarga === 'retornavel'
      ? { texto: 'Retornável', cor: 'text-amber-300 bg-amber-950/50 border-amber-800/50' }
      : { texto: 'Descartável', cor: 'text-sky-300 bg-sky-950/50 border-sky-800/50' };

  const qtdClientes = mapa.codigosClientes?.length || 0;

  return (
    <article className="bg-[#141417] border border-zinc-800/90 rounded-2xl overflow-hidden transition hover:border-zinc-700/80 flex flex-col justify-between">
      {/* LINHA PRINCIPAL: IDENTIFICAÇÃO + TOTAIS + AÇÕES */}
      <div className="p-3.5 sm:p-4 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-base font-black text-white font-mono tracking-tight">
              Mapa {mapa.numeroMapa}
            </span>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${labelCarga.cor}`}>
              {labelCarga.texto}
            </span>
            {totalNoDia !== undefined && totalNoDia > 1 && (
              <span className="text-[11px] font-medium text-zinc-400 bg-zinc-800/80 px-2 py-0.5 rounded-md">
                {posicaoNoDia || 1}º caminhão
              </span>
            )}
          </div>

          <div className="text-xs text-zinc-400 mt-1 flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-zinc-300">{mapa.motorista}</span>
            {mapa.pesoTotalPipaKg ? (
              <>
                <span className="text-zinc-600">•</span>
                <span className="font-mono">{mapa.pesoTotalPipaKg.toLocaleString('pt-BR')} kg</span>
              </>
            ) : null}
          </div>

          {mapa.observacoes && (
            <p className="mt-2 text-xs text-zinc-400 bg-zinc-900/70 px-2.5 py-1.5 rounded-lg border border-zinc-800/80 line-clamp-2">
              {mapa.observacoes}
            </p>
          )}
        </div>

        {/* VALOR E VIAGENS EM DESTAQUE + BOTÕES */}
        <div className="flex items-start gap-2.5 shrink-0">
          <div className="text-right">
            <div className="text-sm sm:text-base font-black text-amber-400 font-mono leading-tight">
              {mapa.quantidadeViagens} {mapa.quantidadeViagens === 1 ? 'viagem' : 'viagens'}
            </div>
            <div className="text-xs sm:text-sm font-bold text-emerald-400 font-mono mt-0.5">
              {formatarMoeda(mapa.valorTotalCentavos)}
            </div>
          </div>

          <div className="flex items-center gap-1">
            {onEditar && (
              <button
                type="button"
                onClick={() => {
                  dispararVibracao(25);
                  onEditar(mapa);
                }}
                title="Editar mapa"
                className="p-2 text-zinc-400 hover:text-white bg-zinc-800/70 hover:bg-zinc-800 rounded-xl transition active:scale-95"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleExcluir}
              title="Excluir mapa"
              className="p-2 text-zinc-400 hover:text-rose-400 bg-zinc-800/70 hover:bg-rose-950/50 rounded-xl transition active:scale-95"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* RODAPÉ RECOLHÍVEL DE CLIENTES */}
      <div className="border-t border-zinc-800/70 bg-[#101013]">
        <button
          type="button"
          onClick={() => {
            dispararVibracao(20);
            setMostrarClientes(!mostrarClientes);
          }}
          className="w-full px-3.5 py-2 flex items-center justify-between text-xs text-zinc-400 hover:text-zinc-200 transition"
        >
          <span className="flex items-center gap-1.5 font-medium">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {qtdClientes === 0
                ? 'Sem clientes vinculados'
                : `${qtdClientes} ${qtdClientes === 1 ? 'cliente em Pipa' : 'clientes em Pipa'}`}
            </span>
          </span>
          <span className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400">
            <span>{mostrarClientes ? 'Ocultar' : 'Detalhes'}</span>
            {mostrarClientes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </button>

        {mostrarClientes && (
          <div className="px-3.5 pb-3 pt-1 border-t border-zinc-800/50">
            {qtdClientes > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                {mapa.codigosClientes.map((codigo, idx) => {
                  const detalhe = mapa.clientesDetalhados?.find(d => d.codigo === codigo);
                  const nomeBar = (catalogoNomes && catalogoNomes[codigo]) || detalhe?.nome;
                  return (
                    <div
                      key={`${codigo}-${idx}`}
                      className="flex items-center gap-2 bg-[#16161A] border border-zinc-800/80 px-2.5 py-1.5 rounded-lg"
                    >
                      <span className="font-mono font-bold text-amber-400 text-[11px] shrink-0">
                        #{codigo}
                      </span>
                      <span
                        className="text-zinc-300 truncate text-[11px]"
                        title={nomeBar || `Cliente ${codigo}`}
                      >
                        {nomeBar || `Cliente ${codigo}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 py-1">Nenhum código de cliente anotado neste mapa.</p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
