'use client';

import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wifi, WifiOff, CloudUpload, CheckCircle2 } from 'lucide-react';
import { db } from '@/db/localDb';

export function SyncStatusHeader() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [mounted, setMounted] = useState<boolean>(false);

  // Monitora alterações na conectividade da rede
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

  // Conta registros locais pendentes de envio à nuvem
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
      <header className="sticky top-0 z-40 bg-[#09090B]/95 backdrop-blur border-b border-[#27272A] px-4 py-2.5 flex items-center justify-between text-xs font-semibold">
        <div className="flex items-center gap-2 text-zinc-400">
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-600 animate-pulse" />
          <span>Carregando FretePipa...</span>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 bg-[#09090B]/95 backdrop-blur border-b border-[#27272A] px-4 py-2.5 flex items-center justify-between text-xs font-medium">
      {/* Indicador de Conexão */}
      <div className="flex items-center gap-2">
        {isOnline ? (
          <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-950/40 border border-emerald-800/50 px-2.5 py-1 rounded-full">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <Wifi className="w-3.5 h-3.5" />
            <span className="font-semibold tracking-wide">ONLINE</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-amber-300 bg-amber-950/50 border border-amber-800/60 px-2.5 py-1 rounded-full">
            <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-semibold tracking-wide">OFFLINE • SALVO NO CELULAR</span>
          </div>
        )}
      </div>

      {/* Indicador de Sincronização / Pendências */}
      <div className="flex items-center gap-1.5">
        {pendencias && pendencias > 0 ? (
          <div
            title={`${pendencias} registro(s) pendente(s) de envio à nuvem`}
            className="flex items-center gap-1.5 text-amber-400 bg-amber-950/30 border border-amber-800/50 px-2.5 py-1 rounded-full"
          >
            <CloudUpload className="w-3.5 h-3.5 animate-pulse" />
            <span>
              <strong className="font-bold">{pendencias}</strong> pendente{pendencias > 1 ? 's' : ''}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1 text-zinc-400 bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span className="text-[11px] text-zinc-300">100% Sincronizado</span>
          </div>
        )}
      </div>
    </header>
  );
}
