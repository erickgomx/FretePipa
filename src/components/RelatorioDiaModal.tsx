'use client';

import React, { useState } from 'react';
import { MapaEntrega, formatarMoeda } from '@/types/domain';
import {
  gerarTextoRelatorioDia,
  copiarParaAreaDeTransferencia,
  abrirNoWhatsApp,
} from '@/services/whatsappExporter';
import {
  X,
  Send,
  Copy,
  Check,
  Calendar,
  Truck,
  Hash,
} from 'lucide-react';

interface RelatorioDiaModalProps {
  dataIso: string;
  mapas: MapaEntrega[];
  aoFechar: () => void;
}

export function RelatorioDiaModal({
  dataIso,
  mapas,
  aoFechar,
}: RelatorioDiaModalProps) {
  const [copiado, setCopiado] = useState<boolean>(false);

  const textoWhatsApp = gerarTextoRelatorioDia(mapas, dataIso);
  const totalViagens = mapas.reduce((acc, m) => acc + m.quantidadeViagens, 0);
  const totalCentavos = mapas.reduce((acc, m) => acc + m.valorTotalCentavos, 0);

  const formatarDataBR = (iso: string) => {
    const partes = iso.split('-');
    return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : iso;
  };

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleCopiar = async () => {
    dispararVibracao(40);
    const sucesso = await copiarParaAreaDeTransferencia(textoWhatsApp);
    if (sucesso) {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    }
  };

  const handleAbrirWhatsApp = () => {
    dispararVibracao(50);
    abrirNoWhatsApp(textoWhatsApp);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-[#18181B] border border-[#27272A] w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="bg-[#202025] px-4 py-3.5 border-b border-[#2B2B30] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-[#25D366]/15 border border-[#25D366]/30 text-[#25D366] p-2 rounded-xl">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">
                Diário do Dia — {formatarDataBR(dataIso)}
              </h2>
              <p className="text-[11px] text-zinc-400 font-medium flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {mapas.length === 1
                    ? '1 Caminhão registrado'
                    : `${mapas.length} Caminhões no mesmo dia`}
                </span>
                <span>•</span>
                <span className="text-emerald-400 font-bold">{totalViagens} viagens</span>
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

        {/* CORPO DO MODAL */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* RESUMO DOS CAMINHÕES DESTE DIA */}
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="bg-[#121215] border border-zinc-800 p-3 rounded-2xl">
              <span className="text-[10px] text-zinc-400 uppercase font-bold tracking-wide">
                Total de Viagens
              </span>
              <div className="text-2xl font-black text-amber-400 font-mono">
                {totalViagens} <span className="text-xs text-zinc-500">viagens</span>
              </div>
            </div>

            <div className="bg-[#121215] border border-zinc-800 p-3 rounded-2xl">
              <span className="text-[10px] text-zinc-400 uppercase font-bold tracking-wide">
                Total Faturado
              </span>
              <div className="text-xl font-black text-emerald-400 font-mono mt-0.5">
                {formatarMoeda(totalCentavos)}
              </div>
            </div>
          </div>

          {/* LISTA RESUMIDA DOS MAPAS DO DIA */}
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-zinc-300 uppercase tracking-wide flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-emerald-400" />
              <span>Caminhões e Motoristas ({mapas.length})</span>
            </span>

            <div className="bg-[#121215] border border-zinc-800 rounded-2xl divide-y divide-zinc-800/80 overflow-hidden text-xs">
              {mapas.map((m, idx) => (
                <div key={m.id} className="p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-zinc-800 text-zinc-400 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="font-bold text-white flex items-center gap-1">
                        <Hash className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Mapa {m.numeroMapa}</span>
                        <span className="text-zinc-500">•</span>
                        <span className="text-zinc-300 font-normal">{m.motorista}</span>
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {m.codigosClientes?.length || 0} clientes • {m.tipoCarga}
                      </div>
                    </div>
                  </div>

                  <div className="text-right font-mono">
                    <span className="font-bold text-amber-400">{m.quantidadeViagens}v</span>
                    <div className="text-[10px] text-emerald-400 font-bold">
                      {formatarMoeda(m.valorTotalCentavos)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PREVIEW DA MENSAGEM DO WHATSAPP */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-zinc-300 uppercase tracking-wide">
                Mensagem Formatada para WhatsApp
              </span>
              <span className="text-[10px] text-zinc-500">
                Padrão Diário Oficial
              </span>
            </div>

            <div className="bg-[#0f0f12] border border-zinc-800 rounded-2xl p-3 max-h-48 overflow-y-auto font-mono text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed select-all">
              {textoWhatsApp}
            </div>
          </div>
        </div>

        {/* RODAPÉ DO MODAL COM BOTÕES DE AÇÃO */}
        <div className="bg-[#202025] p-3 border-t border-[#2B2B30] grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopiar}
            className="min-h-[52px] bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-600 text-white font-bold text-xs rounded-2xl flex items-center justify-center gap-2 border border-zinc-700 transition"
          >
            {copiado ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-300">Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-zinc-400" />
                <span>Copiar Texto</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleAbrirWhatsApp}
            className="min-h-[52px] bg-[#25D366] hover:bg-[#20BA5A] active:bg-[#1DA851] text-black font-black text-xs rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition"
          >
            <Send className="w-4 h-4" />
            <span>Abrir no WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  );
}
