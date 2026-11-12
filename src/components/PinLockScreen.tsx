'use client';

import React, { useState } from 'react';
import { Lock, Delete, ArrowRight, AlertCircle } from 'lucide-react';
import { db } from '@/db/localDb';

interface PinLockScreenProps {
  aoAutenticarSucesso: (pin: string) => void;
}

export function PinLockScreen({ aoAutenticarSucesso }: PinLockScreenProps) {
  const [pin, setPin] = useState<string>('');
  const [isVerificando, setIsVerificando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);

  const dispararVibracao = (duracao: number = 30) => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duracao);
    }
  };

  const handleDigito = (digito: string) => {
    if (pin.length >= 8 || isVerificando) return;
    dispararVibracao(20);
    setErro(null);
    const novoPin = pin + digito;
    setPin(novoPin);

    if (novoPin.length === 4) {
      submeterPin(novoPin);
    }
  };

  const handleApagar = () => {
    dispararVibracao(20);
    setPin(prev => prev.slice(0, -1));
    setErro(null);
  };

  const handleLimpar = () => {
    dispararVibracao(30);
    setPin('');
    setErro(null);
  };

  const submeterPin = async (pinParaTestar: string = pin) => {
    if (!pinParaTestar.trim() || isVerificando) return;

    dispararVibracao(35);
    setIsVerificando(true);
    setErro(null);

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const pinLocal = typeof window !== 'undefined' ? localStorage.getItem('fretepipa_pin') : null;
        if (pinLocal && pinLocal === pinParaTestar.trim()) {
          aoAutenticarSucesso(pinParaTestar.trim());
          return;
        }

        const pinSalvo = await db.configuracoes.get('appPin');
        if (pinSalvo && pinSalvo.valor === pinParaTestar.trim()) {
          if (typeof window !== 'undefined') {
            localStorage.setItem('fretepipa_pin', pinParaTestar.trim());
          }
          aoAutenticarSucesso(pinParaTestar.trim());
          return;
        } else if (!pinSalvo && !pinLocal) {
          throw new Error('Primeiro acesso requer conexão para validar o PIN.');
        } else {
          throw new Error('PIN incorreto no acesso offline.');
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      const res = await fetch('/api/auth-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinParaTestar.trim() }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const data = await res.json();
      if (!res.ok || !data.sucesso) {
        throw new Error(data.erro || 'PIN inválido.');
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('fretepipa_pin', pinParaTestar.trim());
      }
      await db.configuracoes.put({
        chave: 'appPin',
        valor: pinParaTestar.trim(),
        atualizadoEm: Date.now(),
      });

      aoAutenticarSucesso(pinParaTestar.trim());
    } catch (err: any) {
      dispararVibracao(120);
      setErro(err.message || 'PIN incorreto. Tente novamente.');
      setPin('');
    } finally {
      setIsVerificando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#09090B] flex items-center justify-center p-4 select-none overflow-y-auto">
      <div className="w-full max-w-sm bg-[#141417] border border-zinc-800/90 rounded-3xl p-6 space-y-6 shadow-2xl">
        {/* LOGO E TÍTULO */}
        <div className="text-center space-y-2.5">
          <div className="w-16 h-16 mx-auto rounded-2xl overflow-hidden border border-zinc-800 bg-black flex items-center justify-center shadow-md">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="FretePipa" className="w-full h-full object-cover" />
          </div>

          <div>
            <h1 className="text-xl font-black tracking-tight">
              <span className="text-white">FRETE</span>
              <span className="text-amber-400">PIPA</span>
            </h1>
            <p className="text-xs text-zinc-400 flex items-center justify-center gap-1.5 mt-1">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Digite o PIN de acesso</span>
            </p>
          </div>
        </div>

        {/* INDICADORES DO PIN */}
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-3.5 py-1">
            {[0, 1, 2, 3].map(idx => (
              <div
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                  pin.length > idx
                    ? 'bg-amber-400 scale-110'
                    : 'bg-zinc-800 border border-zinc-700'
                }`}
              />
            ))}
          </div>

          {erro && (
            <div className="text-rose-400 text-xs font-medium flex items-center justify-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {isVerificando && (
            <p className="text-xs text-amber-400 font-semibold animate-pulse">
              Verificando...
            </p>
          )}
        </div>

        {/* TECLADO NUMÉRICO */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2 text-center">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
              <button
                key={num}
                type="button"
                disabled={isVerificando}
                onClick={() => handleDigito(num)}
                className="h-13 py-3 rounded-xl bg-[#0E0E11] hover:bg-zinc-800 active:bg-zinc-700 border border-zinc-800 text-xl font-bold text-white active:scale-95 transition flex items-center justify-center"
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={isVerificando}
              onClick={handleLimpar}
              className="py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-400 active:scale-95 transition flex items-center justify-center"
            >
              Limpar
            </button>

            <button
              type="button"
              disabled={isVerificando}
              onClick={() => handleDigito('0')}
              className="py-3 rounded-xl bg-[#0E0E11] hover:bg-zinc-800 active:bg-zinc-700 border border-zinc-800 text-xl font-bold text-white active:scale-95 transition flex items-center justify-center"
            >
              0
            </button>

            <button
              type="button"
              disabled={isVerificando}
              onClick={handleApagar}
              className="py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 active:scale-95 transition flex items-center justify-center"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>

          {pin.length > 0 && pin.length !== 4 && (
            <button
              type="button"
              disabled={isVerificando}
              onClick={() => submeterPin()}
              className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition"
            >
              <span>Entrar</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
