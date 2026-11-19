'use client';

import React, { useState, useEffect, createContext, useContext } from 'react';
import { db } from '@/db/localDb';
import { PinLockScreen } from './PinLockScreen';

interface AuthContextType {
  autenticado: boolean;
  bloquearApp: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  autenticado: false,
  bloquearApp: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [autenticado, setAutenticado] = useState<boolean | null>(null);

  useEffect(() => {
    let montado = true;

    async function checarAutenticacao() {
      try {
        // 0. Se o operador bloqueou manualmente a tela, exige desbloqueio mantendo o PIN salvo para nuvem/offline
        if (typeof window !== 'undefined' && localStorage.getItem('fretepipa_bloqueado') === '1') {
          if (montado) setAutenticado(false);
          return;
        }

        // 1. Checagem ultra-rápida síncrona no localStorage (0ms)
        if (typeof window !== 'undefined') {
          const pinLocalStorage = localStorage.getItem('fretepipa_pin');
          if (pinLocalStorage && pinLocalStorage.trim().length > 0) {
            // Garante que o IndexedDB também tenha o appPin para o syncEngine
            db.configuracoes
              .put({ chave: 'appPin', valor: pinLocalStorage.trim(), atualizadoEm: Date.now() })
              .catch(() => {});
            if (montado) setAutenticado(true);
            return;
          }
        }

        // 2. Fallback no IndexedDB com timeout seguro de 600ms para evitar qualquer travamento
        const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 600));

        const queryPromise = (async () => {
          try {
            const pinSalvo = await db.configuracoes.get('appPin');
            return pinSalvo?.valor as string | undefined;
          } catch {
            return null;
          }
        })();

        const resultado = await Promise.race([queryPromise, timeoutPromise]);

        if (montado) {
          if (resultado && typeof resultado === 'string' && resultado.trim().length > 0) {
            // Sincroniza também no localStorage para próximos boots imediatos
            if (typeof window !== 'undefined') {
              localStorage.setItem('fretepipa_pin', resultado.trim());
            }
            setAutenticado(true);
          } else {
            // Não autenticado: mostra tela de PIN imediatamente
            setAutenticado(false);
          }
        }
      } catch (err) {
        console.warn('[AuthGate] Erro ao verificar credencial local:', err);
        if (montado) setAutenticado(false);
      }
    }

    checarAutenticacao();

    const handlePinInvalido = () => {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('fretepipa_pin');
        localStorage.setItem('fretepipa_bloqueado', '1');
      }
      db.configuracoes.delete('appPin').catch(() => {});
      if (montado) setAutenticado(false);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('fretepipa:pin-invalido', handlePinInvalido);
    }

    return () => {
      montado = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('fretepipa:pin-invalido', handlePinInvalido);
      }
    };
  }, []);

  const handleSucesso = async (pinValido: string) => {
    const pinLimpo = pinValido.trim();
    if (typeof window !== 'undefined') {
      localStorage.removeItem('fretepipa_bloqueado');
      localStorage.setItem('fretepipa_pin', pinLimpo);
    }
    try {
      await db.configuracoes.put({
        chave: 'appPin',
        valor: pinLimpo,
        atualizadoEm: Date.now(),
      });
    } catch {}
    setAutenticado(true);
  };

  const bloquearApp = async () => {
    try {
      // Bloqueia apenas a sessão da tela, preservando o PIN para sincronização em nuvem e desbloqueio offline
      if (typeof window !== 'undefined') {
        localStorage.setItem('fretepipa_bloqueado', '1');
      }
      setAutenticado(false);
    } catch (err) {
      console.error('Erro ao bloquear app:', err);
      setAutenticado(false);
    }
  };

  // Se ainda estiver checando os primeiros milissegundos
  if (autenticado === null) {
    return (
      <div className="fixed inset-0 bg-[#09090B] flex flex-col items-center justify-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icon.svg"
          alt="FretePipa"
          className="w-16 h-16 rounded-2xl animate-pulse"
        />
        <div className="text-xs font-black tracking-widest uppercase">
          <span className="text-white">FRETE</span>
          <span className="text-[#EAB308]">PIPA</span>
        </div>
      </div>
    );
  }

  // Se não autenticado, exibe tela de bloqueio com PIN
  if (!autenticado) {
    return <PinLockScreen aoAutenticarSucesso={handleSucesso} />;
  }

  return (
    <AuthContext.Provider value={{ autenticado, bloquearApp }}>
      {children}
    </AuthContext.Provider>
  );
}
