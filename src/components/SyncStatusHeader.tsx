'use client';

import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wifi, WifiOff, CloudUpload, CheckCircle2, RefreshCw } from 'lucide-react';
import { db } from '@/db/localDb';
import {
  assinarProgressoSincronizacao,
  obterProgressoAtual,
  ProgressoSincronizacao,
  sincronizarComNuvem,
} from '@/services/syncEngine';

export function SyncStatusHeader() {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [mounted, setMounted] = useState<boolean>(false);
  const [progresso, setProgresso] = useState<ProgressoSincronizacao>(obterProgressoAtual);

  useEffect(() => {
    setMounted(true);
    setIsOnline(navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const desinscrever = assinarProgressoSincronizacao(novoProgresso => {
      setProgresso(novoProgresso);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      desinscrever();
    };
  }, []);

  const pendencias = useLiveQuery(async () => {
    try {
      const mapasPendentes = await db.mapas.filter(m => !m.sincronizado).count();
      const quinzenasPendentes = await db.quinzenas.filter(q => !q.sincronizado).count();
      const clientesPendentes = await db.catalogoClientes.filter(c => !c.sincronizado).count();
      return mapasPendentes + quinzenasPendentes + clientesPendentes;
    } catch {
      return 0;
    }
  }, []);

  const handleDispararSync = () => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(30);
    }
    sincronizarComNuvem().catch(() => {});
  };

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
    <div className="sticky top-0 z-40">
      <header className="bg-[#0A0A0C]/95 backdrop-blur-md border-b border-[#222226] px-3.5 py-2.5 flex items-center justify-between text-xs font-medium">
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

          {/* Status Sincronização clicável */}
          {progresso.ativo ? (
            <button
              type="button"
              disabled
              title={progresso.mensagem}
              className="flex items-center gap-1.5 text-amber-300 bg-amber-950/50 border border-amber-500/60 px-2.5 py-0.5 rounded-full text-[11px] font-bold animate-pulse"
            >
              <RefreshCw className="w-3 h-3 animate-spin text-amber-400" />
              <span className="font-mono">{progresso.porcentagem}%</span>
            </button>
          ) : pendencias && pendencias > 0 ? (
            <button
              type="button"
              onClick={handleDispararSync}
              title={`${pendencias} item(s) salvo(s) no celular aguardando sincronização com a nuvem (Toque para sincronizar)`}
              className="flex items-center gap-1 text-amber-400 bg-amber-950/40 hover:bg-amber-900/60 active:scale-95 border border-amber-800/60 px-2 py-0.5 rounded-full text-[11px] transition cursor-pointer"
            >
              <CloudUpload className="w-3 h-3 animate-pulse" />
              <span className="font-mono font-bold">{pendencias}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDispararSync}
              title="Todos os dados salvos e sincronizados com a nuvem Neon (Toque para verificar)"
              className="flex items-center gap-1 text-zinc-400 hover:text-white bg-zinc-900 active:scale-95 border border-zinc-800 px-2 py-0.5 rounded-full text-[11px] transition cursor-pointer"
            >
              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            </button>
          )}
        </div>
      </header>

      {/* BARRA DE PROGRESSO EM TEMPO REAL QUANDO A SINCRONIZAÇÃO ESTÁ ATIVA */}
      {progresso.ativo && (
        <div className="bg-[#121215] border-b border-zinc-800 shadow-md animate-in slide-in-from-top-1">
          {/* Linha de barra de progresso visual */}
          <div className="w-full bg-zinc-800 h-1.5 overflow-hidden relative">
            <div
              className={`h-full transition-all duration-300 ease-out ${
                progresso.etapa === 'erro'
                  ? 'bg-rose-500'
                  : 'bg-gradient-to-r from-[#EAB308] via-emerald-400 to-emerald-500'
              }`}
              style={{ width: `${Math.max(5, progresso.porcentagem)}%` }}
            />
          </div>

          {/* Rótulo de status e porcentagem */}
          <div className="px-3.5 py-1 flex items-center justify-between text-[11px] text-zinc-300">
            <div className="flex items-center gap-1.5 font-medium truncate">
              {progresso.etapa === 'erro' ? (
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              ) : (
                <RefreshCw className="w-3 h-3 animate-spin text-emerald-400 shrink-0" />
              )}
              <span className="truncate">{progresso.mensagem}</span>
            </div>
            <span className="font-mono font-bold text-emerald-400 shrink-0 ml-2">
              {progresso.porcentagem}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
