'use client';

import React from 'react';
import { Settings, ShieldCheck } from 'lucide-react';

export default function ConfiguracoesPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
        <div className="bg-zinc-800 border border-zinc-700 text-zinc-300 p-2 rounded-xl">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-base font-black text-white">Configurações & Ajustes</h1>
          <p className="text-xs text-zinc-400">Tarifa, sincronização na nuvem e backup local</p>
        </div>
      </div>

      <div className="bg-[#141417] border border-dashed border-zinc-800 rounded-3xl p-8 text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 flex items-center justify-center text-emerald-400 border border-zinc-800">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-white">Módulo de Configuração Local</h3>
        <p className="text-xs text-zinc-400 max-w-xs mx-auto">
          Tarifa padrão de R$ 52,50 ativa no Dexie.js e pronto para backup/sincronização na nuvem.
        </p>
      </div>
    </div>
  );
}
