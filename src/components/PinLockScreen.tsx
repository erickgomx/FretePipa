'use client';

import React, { useState } from 'react';
import { Lock, Delete, ArrowRight, AlertCircle, Waves } from 'lucide-react';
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
    dispararVibracao(25);
    setErro(null);
    const novoPin = pin + digito;
    setPin(novoPin);

    // Auto-submissão inteligente se atingir 4 dígitos
    if (novoPin.length === 4) {
      submeterPin(novoPin);
    }
  };

  const handleApagar = () => {
    dispararVibracao(25);
    setPin(prev => prev.slice(0, -1));
    setErro(null);
  };

  const handleLimpar = () => {
    dispararVibracao(35);
    setPin('');
    setErro(null);
  };

  const submeterPin = async (pinParaTestar: string = pin) => {
    if (!pinParaTestar.trim() || isVerificando) return;

    dispararVibracao(40);
    setIsVerificando(true);
    setErro(null);

    try {
      // Se estiver offline, verifica contra o PIN memorizado no celular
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

      // Validação com o servidor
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

      // Salva no banco local e no localStorage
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
      dispararVibracao(150);
      setErro(err.message || 'PIN incorreto. Tente novamente.');
      setPin('');
    } finally {
      setIsVerificando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0C] flex flex-col justify-between max-w-lg mx-auto p-5 select-none overflow-y-auto">
      {/* CABEÇALHO COM A LOGO OFICIAL FRETEPIPA */}
      <div className="text-center pt-4 space-y-3">
        <div className="relative w-full max-w-[280px] mx-auto rounded-3xl overflow-hidden border border-zinc-800/80 shadow-2xl shadow-emerald-950/20 bg-black/60 aspect-[16/9] flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.jpg"
            alt="FretePipa — Logo Oficial"
            className="w-full h-full object-cover"
          />
        </div>

        <div>
          <h1 className="text-2xl font-black tracking-tight leading-none">
            <span className="text-white">FRETE</span>
            <span className="text-[#EAB308]">PIPA</span>
          </h1>
          <p className="text-[11px] font-bold text-zinc-400 mt-1 uppercase tracking-widest flex items-center justify-center gap-1.5">
            <span>Transbordo</span>
            <span className="text-zinc-600">•</span>
            <span>Auditoria</span>
            <span className="text-zinc-600">•</span>
            <span className="text-emerald-400">Pipa RN</span>
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-zinc-900/90 border border-zinc-800 rounded-full text-xs text-zinc-400 font-medium">
          <Lock className="w-3.5 h-3.5 text-[#EAB308]" />
          <span>Digite o PIN de Acesso Operacional</span>
        </div>
      </div>

      {/* INDICADORES DO PIN (DOTS COM CORES DA MARCA) */}
      <div className="py-2 text-center space-y-2.5">
        <div className="flex items-center justify-center gap-4">
          {[0, 1, 2, 3].map(idx => (
            <div
              key={idx}
              className={`w-4 h-4 rounded-full transition-all duration-200 border-2 ${
                pin.length > idx
                  ? 'bg-[#EAB308] border-[#EAB308] scale-125 shadow-lg shadow-amber-500/50'
                  : 'bg-zinc-800 border-zinc-700'
              }`}
            />
          ))}
        </div>

        {erro && (
          <div className="text-rose-400 text-xs font-bold flex items-center justify-center gap-1.5 animate-shake">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {isVerificando && (
          <p className="text-xs text-[#EAB308] font-bold animate-pulse">
            Validando credencial...
          </p>
        )}
      </div>

      {/* TECLADO NUMÉRICO TÁTIL OUTDOOR */}
      <div className="w-full max-w-xs mx-auto pb-4 space-y-2.5">
        <div className="grid grid-cols-3 gap-2.5 text-center">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(num => (
            <button
              key={num}
              type="button"
              disabled={isVerificando}
              onClick={() => handleDigito(num)}
              className="h-14 rounded-2xl bg-[#161619] hover:bg-zinc-800 active:bg-emerald-600/30 border border-[#27272A] text-2xl font-black text-white active:scale-95 transition shadow-md flex items-center justify-center"
            >
              {num}
            </button>
          ))}

          {/* LINHA INFERIOR DO TECLADO: LIMPAR, 0, APAGAR */}
          <button
            type="button"
            disabled={isVerificando}
            onClick={handleLimpar}
            className="h-14 rounded-2xl bg-zinc-900/60 hover:bg-zinc-800 active:bg-zinc-700 border border-zinc-800 text-xs font-bold text-zinc-400 active:scale-95 transition flex items-center justify-center uppercase"
          >
            Limpar
          </button>

          <button
            type="button"
            disabled={isVerificando}
            onClick={() => handleDigito('0')}
            className="h-14 rounded-2xl bg-[#161619] hover:bg-zinc-800 active:bg-emerald-600/30 border border-[#27272A] text-2xl font-black text-white active:scale-95 transition shadow-md flex items-center justify-center"
          >
            0
          </button>

          <button
            type="button"
            disabled={isVerificando}
            onClick={handleApagar}
            className="h-14 rounded-2xl bg-zinc-900/60 hover:bg-zinc-800 active:bg-zinc-700 border border-zinc-800 text-zinc-400 active:scale-95 transition flex items-center justify-center"
          >
            <Delete className="w-6 h-6" />
          </button>
        </div>

        {/* BOTÃO MANUAL DE ENTRAR CASO O PIN TENHA MAIS DE 4 DÍGITOS */}
        {pin.length > 0 && pin.length !== 4 && (
          <button
            type="button"
            disabled={isVerificando}
            onClick={() => submeterPin()}
            className="w-full h-12 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-1.5 transition active:scale-95 shadow-md shadow-emerald-950/40"
          >
            <span>Acessar FretePipa</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
