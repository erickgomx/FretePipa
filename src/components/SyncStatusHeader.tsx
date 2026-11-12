'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  WifiOff,
  CloudUpload,
  CheckCircle2,
  RefreshCw,
  BookOpen,
  CalendarRange,
  Users,
  Settings,
} from 'lucide-react';
import { db } from '@/db/localDb';
import {
  assinarProgressoSincronizacao,
  obterProgressoAtual,
  ProgressoSincronizacao,
  sincronizarComNuvem,
} from '@/services/syncEngine';

export function SyncStatusHeader() {
  const pathname = usePathname();
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [mounted, setMounted] = useState<boolean>(false);
  const [progresso, setProgresso] = useState<ProgressoSincronizacao>(obterProgressoAtual);

  const rotas = [
    { nome: 'Caderno', href: '/', icone: BookOpen, ativo: pathname === '/' },
    { nome: 'Quinzena', href: '/quinzenas', icone: CalendarRange, ativo: pathname.startsWith('/quinzenas') },
    { nome: 'Clientes', href: '/clientes', icone: Users, ativo: pathname.startsWith('/clientes') },
    { nome: 'Ajustes', href: '/configuracoes', icone: Settings, ativo: pathname.startsWith('/configuracoes') },
  ];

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

  return (
    <div className="sticky top-0 z-40 bg-[#0A0A0C]/95 backdrop-blur-md border-b border-zinc-800/80">
      <header className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
        {/* MARCA FRETEPIPA */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg overflow-hidden border border-zinc-800 bg-black flex items-center justify-center shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="FretePipa" className="w-full h-full object-cover" />
          </div>
          <div className="font-black text-sm sm:text-base tracking-tight">
            <span className="text-white">FRETE</span>
            <span className="text-amber-400">PIPA</span>
          </div>
        </Link>

        {/* NAVEGAÇÃO DESKTOP / TABLET */}
        <nav className="hidden md:flex items-center gap-1 bg-zinc-900/90 p-1 rounded-xl border border-zinc-800">
          {rotas.map(rota => {
            const Icone = rota.icone;
            return (
              <Link
                key={rota.href}
                href={rota.href}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  rota.ativo
                    ? 'bg-zinc-800 text-emerald-400 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/40'
                }`}
              >
                <Icone className="w-4 h-4" />
                <span>{rota.nome}</span>
              </Link>
            );
          })}
        </nav>

        {/* STATUS ONLINE E SINCRONIZAÇÃO */}
        {mounted ? (
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <div
                title="Sem internet — Dados salvos no aparelho"
                className="flex items-center gap-1.5 text-amber-300 bg-amber-950/60 border border-amber-800/60 px-2.5 py-1 rounded-full text-xs font-semibold"
              >
                <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                <span>Offline</span>
              </div>
            )}

            {progresso.ativo ? (
              <button
                type="button"
                disabled
                title={progresso.mensagem}
                className="flex items-center gap-1.5 text-amber-300 bg-amber-950/50 border border-amber-500/50 px-2.5 py-1 rounded-full text-xs font-semibold"
              >
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                <span className="font-mono">{progresso.porcentagem}%</span>
              </button>
            ) : pendencias && pendencias > 0 ? (
              <button
                type="button"
                onClick={handleDispararSync}
                title={`${pendencias} item(s) aguardando envio para a nuvem`}
                className="flex items-center gap-1.5 text-amber-300 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-800/60 px-2.5 py-1 rounded-full text-xs font-semibold transition active:scale-95"
              >
                <CloudUpload className="w-3.5 h-3.5 text-amber-400" />
                <span>Sincronizar ({pendencias})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDispararSync}
                title={isOnline ? 'Dados sincronizados (toque para atualizar)' : 'Salvo no aparelho'}
                className="flex items-center gap-1.5 text-zinc-400 hover:text-zinc-200 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 px-2.5 py-1 rounded-full text-xs font-medium transition active:scale-95"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span className="hidden sm:inline">{isOnline ? 'Sincronizado' : 'Salvo'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="w-16 h-6 rounded-full bg-zinc-900 animate-pulse" />
        )}
      </header>

      {/* BARRA DE PROGRESSO QUANDO A SINCRONIZAÇÃO ESTÁ ATIVA */}
      {mounted && progresso.ativo && (
        <div className="bg-zinc-900/95 border-t border-zinc-800">
          <div className="w-full bg-zinc-800 h-1 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ease-out ${
                progresso.etapa === 'erro' ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(5, progresso.porcentagem)}%` }}
            />
          </div>
          <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-1 flex items-center justify-between text-[11px] text-zinc-400">
            <span className="truncate">{progresso.mensagem}</span>
            <span className="font-mono font-semibold text-emerald-400 ml-2">
              {progresso.porcentagem}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
