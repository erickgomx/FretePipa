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
    dispararVibracao(35);
    const sucesso = await copiarParaAreaDeTransferencia(textoWhatsApp);
    if (sucesso) {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    }
  };

  const handleAbrirWhatsApp = () => {
    dispararVibracao(40);
    abrirNoWhatsApp(textoWhatsApp);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#141417] border border-zinc-800 w-full max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* CABEÇALHO */}
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              Resumo do Dia — {formatarDataBR(dataIso)}
            </h2>
            <p className="text-xs text-zinc-400">
              {mapas.length} {mapas.length === 1 ? 'caminhão' : 'caminhões'} •{' '}
              <span className="text-amber-400 font-semibold">{totalViagens} viagens</span> •{' '}
              <span className="text-emerald-400 font-semibold">{formatarMoeda(totalCentavos)}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-800/80 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="bg-[#0E0E11] border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 text-xs">
            {mapas.map((m, idx) => (
              <div key={m.id} className="p-2.5 flex items-center justify-between">
                <div>
                  <span className="font-bold text-white font-mono">
                    {idx + 1}. Mapa {m.numeroMapa}
                  </span>
                  <span className="text-zinc-400 ml-2">
                    {m.motorista} ({m.codigosClientes?.length || 0} clientes)
                  </span>
                </div>
                <div className="font-mono font-bold">
                  <span className="text-amber-400">{m.quantidadeViagens}v</span>
                  <span className="text-zinc-600 mx-1">•</span>
                  <span className="text-emerald-400">{formatarMoeda(m.valorTotalCentavos)}</span>
                </div>
              </div>
            ))}
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-400 mb-1.5">
              Mensagem para WhatsApp
            </span>
            <div className="bg-[#0E0E11] border border-zinc-800 rounded-xl p-3 max-h-52 overflow-y-auto font-mono text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed select-all">
              {textoWhatsApp}
            </div>
          </div>
        </div>

        {/* RODAPÉ */}
        <div className="p-3 border-t border-zinc-800 bg-[#101013] grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopiar}
            className="min-h-[46px] bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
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
            className="min-h-[46px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
          >
            <Send className="w-4 h-4" />
            <span>Enviar no WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  );
}
