'use client';

import React, { useState } from 'react';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import { ChevronDown, ChevronUp, Users } from 'lucide-react';

interface TabelaEspelhoFadelProps {
  mapas: MapaEntrega[];
  onSelecionarMapa?: (mapa: MapaEntrega) => void;
}

export function TabelaEspelhoFadel({ mapas, onSelecionarMapa }: TabelaEspelhoFadelProps) {
  const [mapaExpandidoId, setMapaExpandidoId] = useState<string | null>(null);

  const mapasOrdenados = [...mapas].sort((a, b) => {
    if (a.dataOperacao !== b.dataOperacao) {
      return a.dataOperacao.localeCompare(b.dataOperacao);
    }
    return a.numeroMapa.localeCompare(b.numeroMapa);
  });

  const totalViagens = mapasOrdenados.reduce((acc, m) => acc + m.quantidadeViagens, 0);
  const totalGeralCentavos = mapasOrdenados.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

  const formatarDataBR = (dataIso: string) => {
    if (!dataIso) return '';
    const partes = dataIso.split('-');
    if (partes.length === 3) {
      return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return dataIso;
  };

  const toggleExpandir = (id: string) => {
    setMapaExpandidoId(prev => (prev === id ? null : id));
  };

  if (mapasOrdenados.length === 0) {
    return (
      <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-2xl p-8 text-center text-zinc-400 text-xs">
        Nenhum mapa vinculado a este período ainda.
      </div>
    );
  }

  return (
    <div className="bg-[#141417] border border-zinc-800/90 rounded-2xl overflow-hidden">
      {/* CABEÇALHO */}
      <div className="px-4 py-3 border-b border-zinc-800/90 flex items-center justify-between">
        <div>
          <h3 className="text-xs sm:text-sm font-bold text-white">
            Espelho de Viagens (Padrão Fadel)
          </h3>
          <p className="text-[11px] text-zinc-400">
            Toque em uma linha para ver os clientes ou contestar divergência
          </p>
        </div>
        <span className="text-xs font-mono font-semibold bg-zinc-800/90 text-zinc-300 px-2.5 py-1 rounded-lg">
          {mapasOrdenados.length} {mapasOrdenados.length === 1 ? 'mapa' : 'mapas'}
        </span>
      </div>

      {/* TABELA RESPONSIVA */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#101013] text-zinc-400 uppercase font-semibold text-[11px] border-b border-zinc-800">
              <th className="py-2.5 px-3 sm:px-4">Mapa / Motorista</th>
              <th className="py-2.5 px-3">Data</th>
              <th className="py-2.5 px-3 text-center">Viagens</th>
              <th className="py-2.5 px-3 text-right hidden sm:table-cell">Unitário</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Total</th>
              <th className="py-2.5 px-2 text-center w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 font-mono">
            {mapasOrdenados.map(m => {
              const estaExpandido = mapaExpandidoId === m.id;
              return (
                <React.Fragment key={m.id}>
                  <tr
                    onClick={() => toggleExpandir(m.id)}
                    className="cursor-pointer transition-colors hover:bg-zinc-800/50 active:bg-zinc-800"
                  >
                    <td className="py-3 px-3 sm:px-4 font-bold text-white">
                      {m.numeroMapa}
                      <span className="block text-[10px] text-zinc-400 font-sans font-normal uppercase">
                        {m.motorista}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-zinc-300 whitespace-nowrap">
                      {formatarDataBR(m.dataOperacao)}
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-amber-400 text-sm">
                      {m.quantidadeViagens}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-400 hidden sm:table-cell">
                      {formatarMoeda(m.valorUnitarioCentavos)}
                    </td>
                    <td className="py-3 px-3 sm:px-4 text-right font-bold text-emerald-400 whitespace-nowrap">
                      {formatarMoeda(m.valorTotalCentavos)}
                    </td>
                    <td className="py-3 px-2 text-center text-zinc-500">
                      {estaExpandido ? (
                        <ChevronUp className="w-4 h-4 mx-auto text-zinc-300" />
                      ) : (
                        <ChevronDown className="w-4 h-4 mx-auto" />
                      )}
                    </td>
                  </tr>

                  {estaExpandido && (
                    <tr className="bg-[#101013]">
                      <td colSpan={6} className="p-3.5 text-xs font-sans">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <span className="font-semibold text-zinc-300 flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Clientes em Pipa ({m.codigosClientes?.length || 0})</span>
                            </span>
                            {onSelecionarMapa && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onSelecionarMapa(m);
                                }}
                                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-amber-300 rounded-lg font-semibold text-[11px] transition"
                              >
                                Auditar / Contestar este mapa
                              </button>
                            )}
                          </div>

                          {m.codigosClientes && m.codigosClientes.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 font-mono">
                              {m.codigosClientes.map(c => (
                                <span
                                  key={c}
                                  className="bg-zinc-900 text-amber-300 px-2 py-0.5 rounded-md text-[11px] border border-zinc-800"
                                >
                                  #{c}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-zinc-500 text-[11px]">Sem códigos registrados</p>
                          )}

                          {m.observacoes && (
                            <p className="text-zinc-400 text-[11px]">
                              <strong className="text-zinc-300">Obs:</strong> {m.observacoes}
                            </p>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="bg-[#1C1C22] text-white font-bold text-xs border-t border-zinc-700">
              <td colSpan={2} className="py-3 px-3 sm:px-4 uppercase text-zinc-300">
                Total da Quinzena
              </td>
              <td className="py-3 px-3 text-center text-sm font-black font-mono text-amber-400">
                {totalViagens}v
              </td>
              <td className="py-3 px-3 text-right text-zinc-400 font-mono hidden sm:table-cell">
                R$ 52,50
              </td>
              <td className="py-3 px-3 sm:px-4 text-right text-sm font-black font-mono text-emerald-400 whitespace-nowrap">
                {formatarMoeda(totalGeralCentavos)}
              </td>
              <td className="py-3 px-2"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
