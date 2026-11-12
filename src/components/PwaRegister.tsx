'use client';

import { useEffect } from 'react';
import { sincronizarComNuvem } from '@/services/syncEngine';

export function PwaRegister() {
  useEffect(() => {
    // 1. Registro do Service Worker para suporte Offline PWA
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then(reg => {
          console.info('[PWA] Service Worker registrado com escopo:', reg.scope);
          reg.update().catch(() => {});
        })
        .catch(err => {
          console.warn('[PWA] Falha ao registrar Service Worker:', err);
        });
    }

    // 2. Listener para sincronização automática ao restabelecer conexão de rede
    const handleVoltouOnline = () => {
      console.info('[PWA] Dispositivo voltou a ficar ONLINE. Disparando sincronização...');
      sincronizarComNuvem().catch(err => {
        console.warn('[PWA] Sincronização automática pós-reconectar falhou:', err);
      });
    };

    window.addEventListener('online', handleVoltouOnline);
    return () => {
      window.removeEventListener('online', handleVoltouOnline);
    };
  }, []);

  return null;
}
