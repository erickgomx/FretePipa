'use client';

import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wifi, WifiOff, CloudUpload, CheckCircle2 } from 'lucide-react';
import { db } from '@/db/localDb';

export function SyncStatusHeader() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
    setIsOnline(navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const pendencias = useLiveQuery(async () => {
    try {
      const mapasPendentes = await db.mapas.filter(m => !m.sincronizado).count();
      const quinzenasPendentes = await db.quinzenas.filter(q => !q.sincronizado).count();
      return mapasPendentes + quinzenasPendentes;
    } catch {
      return 0;
    }
  }, []);

  if (!mounted) {
    return (
      <header className="sticky top-0 z-40 bg-[#0A0A0C]/95 backdrop-blur border-b border-[#222226] px-4 py-2.5 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-zinc-800 animate-pulse" />
          <span className="font-black tracking-tight text-sm">
            <span className="text-white">FRETE</span>
            <span className="text-[#EAB308]">PIPA</span>
          </span>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 bg-[#0A0A0C]/95 backdrop-blur-md border-b border-[#222226] px-3.5 py-2.5 flex items-center justify-between text-xs font-medium">
      {/* MARCA FRETEPIPA */}
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl overflow-hidden border border-zinc-700/80 bg-black flex items-center justify-center shrink-0 shadow-md">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="FretePipa" className="w-full h-full object-cover" />
        </div>
        <div className="leading-none">
          <div className="font-black text-sm tracking-tight">
            <span className="text-white">FRETE</span>
            <span className="text-[#EAB308]">PIPA</span>
          </div>
          <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-wider">
            Transbordo & Frete
          </span>
        </div>
      </div>

      {/* STATUS ONLINE E SINCRONIZAÇÃO */}
      <div className="flex items-center gap-1.5">
        {/* Status Conexão */}
        {isOnline ? (
          <div
            title="Conectado à internet"
            className="flex items-center gap-1 text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 px-2 py-0.5 rounded-full text-[11px] font-bold"
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
            </span>
            <span>Online</span>
          </div>
        ) : (
          <div
            title="Sem internet — Dados salvos no celular"
            className="flex items-center gap-1 text-amber-300 bg-amber-950/60 border border-amber-800/70 px-2 py-0.5 rounded-full text-[11px] font-bold"
          >
            <WifiOff className="w-3 h-3 text-amber-400" />
            <span>Offline</span>
          </div>
        )}

        {/* Status Sincronização */}
        {pendencias && pendencias > 0 ? (
          <div
            title={`${pendencias} item(s) salvo(s) no celular aguardando sincronização com a nuvem`}
            className="flex items-center gap-1 text-amber-400 bg-amber-950/30 border border-amber-800/50 px-2 py-0.5 rounded-full text-[11px]"
          >
            <CloudUpload className="w-3 h-3 animate-pulse" />
            <span className="font-mono font-bold">{pendencias}</span>
          </div>
        ) : (
          <div
            title="Todos os dados salvos e sincronizados com a nuvem"
            className="flex items-center gap-1 text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-full text-[11px]"
          >
            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
          </div>
        )}
      </div>
    </header>
  );
}
