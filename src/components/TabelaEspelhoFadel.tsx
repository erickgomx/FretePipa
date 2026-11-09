'use client';

import React, { useState } from 'react';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import { ChevronDown, ChevronUp, Users, AlertCircle } from 'lucide-react';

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
      <div className="bg-[#18181B] border border-zinc-800 rounded-2xl p-6 text-center text-zinc-400 text-xs italic">
        Nenhum mapa vinculado a esta quinzena ainda.
      </div>
    );
  }

  return (
    <div className="bg-[#18181B] border border-[#27272A] rounded-2xl overflow-hidden shadow-xl">
      {/* CABEÇALHO DO ESPELHO PLANILHA FADEL */}
      <div className="bg-[#202025] px-4 py-3 border-b border-[#2B2B30] flex items-center justify-between">
        <div>
          <h3 className="text-xs font-black text-white tracking-wider uppercase">
            Controle Viagens — Freteiro PIPA
          </h3>
          <p className="text-[11px] text-zinc-400">
            Padrão oficial de faturamento e emissão de NFS-e (Fadel Transportes)
          </p>
        </div>
        <span className="text-[11px] font-mono font-bold bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded">
          {mapasOrdenados.length} mapas
        </span>
      </div>

      {/* TABELA RESPONSIVA */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#141417] text-zinc-400 uppercase font-bold text-[11px] border-b border-[#27272A]">
              <th className="py-2.5 px-3">MAPA</th>
              <th className="py-2.5 px-3">DATA</th>
              <th className="py-2.5 px-3 text-center">QTDE VIAGENS</th>
              <th className="py-2.5 px-3 text-right">VALOR UNIT.</th>
              <th className="py-2.5 px-3 text-right">TOTAL</th>
              <th className="py-2.5 px-2 text-center w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#27272A]/80 font-mono">
            {mapasOrdenados.map((m, idx) => {
              const estaExpandido = mapaExpandidoId === m.id;
              return (
                <React.Fragment key={m.id}>
                  <tr
                    onClick={() => toggleExpandir(m.id)}
                    className={`cursor-pointer transition-colors ${
                      idx % 2 === 0 ? 'bg-[#18181B]' : 'bg-[#151518]'
                    } hover:bg-zinc-800/60 active:bg-zinc-800`}
                  >
                    <td className="py-3 px-3 font-bold text-white tracking-tight">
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
                    <td className="py-3 px-3 text-right text-zinc-400">
                      {formatarMoeda(m.valorUnitarioCentavos)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-emerald-400">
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

                  {/* LINHA EXPANDIDA COM AUDITORIA DOS CÓDIGOS DESTE MAPA */}
                  {estaExpandido && (
                    <tr className="bg-[#111114] border-y border-zinc-800">
                      <td colSpan={6} className="p-3 text-[11px] font-sans">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-zinc-300 flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-amber-400" />
                              Clientes de Pipa Registrados ({m.codigosClientes?.length || 0}):
                            </span>
                            {onSelecionarMapa && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onSelecionarMapa(m);
                                }}
                                className="text-emerald-400 hover:underline font-bold text-[11px] flex items-center gap-1"
                              >
                                <span>Auditar / Contestar</span>
                              </button>
                            )}
                          </div>

                          {m.codigosClientes && m.codigosClientes.length > 0 ? (
                            <div className="flex flex-wrap gap-1 font-mono">
                              {m.codigosClientes.map(c => (
                                <span
                                  key={c}
                                  className="bg-zinc-800 text-amber-300 px-2 py-0.5 rounded text-[11px] border border-zinc-700"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-zinc-500 italic">Sem códigos registrados</p>
                          )}

                          {m.observacoes && (
                            <p className="text-zinc-400 italic">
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

          {/* RODAPÉ DESTACADO EM AMARELO OURO (#FACC15) COM TEXTO PRETO EM NEGRITO */}
          <tfoot>
            <tr className="bg-[#FACC15] text-black font-black text-xs uppercase tracking-wider border-t-2 border-black">
              <td colSpan={2} className="py-3 px-3 font-extrabold text-sm">
                TOTAL GERAL:
              </td>
              <td className="py-3 px-3 text-center text-base font-extrabold font-mono">
                {totalViagens} VIAGENS
              </td>
              <td className="py-3 px-3 text-right text-[11px] font-bold">
                R$ 52,50
              </td>
              <td className="py-3 px-3 text-right text-base font-extrabold font-mono whitespace-nowrap">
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
