'use client';

import React from 'react';
import { CalendarRange, Sparkles } from 'lucide-react';

export default function QuinzenasPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
        <div className="bg-amber-500/15 border border-amber-500/30 text-amber-400 p-2 rounded-xl">
          <CalendarRange className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-base font-black text-white">Conciliação Quinzenal</h1>
          <p className="text-xs text-zinc-400">Espelho da planilha da Fadel Transportes</p>
        </div>
      </div>

      <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-3xl p-8 text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 flex items-center justify-center text-amber-400 border border-zinc-800">
          <Sparkles className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-white">Painel Quinzenal Preparado</h3>
        <p className="text-xs text-zinc-400 max-w-xs mx-auto">
          Módulo de conferência de viagens, espelho de faturamento e exportação para WhatsApp pronto para ser expandido na Fase 3.
        </p>
      </div>
    </div>
  );
}
