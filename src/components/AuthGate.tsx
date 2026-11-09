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
    async function checarAutenticacao() {
      try {
        const pinSalvo = await db.configuracoes.get('appPin');
        if (pinSalvo && typeof pinSalvo.valor === 'string' && pinSalvo.valor.trim().length > 0) {
          setAutenticado(true);
        } else {
          setAutenticado(false);
        }
      } catch {
        setAutenticado(false);
      }
    }
    checarAutenticacao();
  }, []);

  const handleSucesso = () => {
    setAutenticado(true);
  };

  const bloquearApp = async () => {
    try {
      await db.configuracoes.delete('appPin');
      setAutenticado(false);
    } catch (err) {
      console.error('Erro ao bloquear app:', err);
    }
  };

  // Enquanto carrega o estado do IndexedDB
  if (autenticado === null) {
    return (
      <div className="fixed inset-0 bg-[#09090B] flex items-center justify-center text-xs text-zinc-500 font-bold uppercase tracking-widest">
        Carregando FretePipa...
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
