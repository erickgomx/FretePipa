'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, CalendarRange, Users, Settings } from 'lucide-react';

export function BottomNav() {
  const pathname = usePathname();

  const rotas = [
    {
      nome: 'Caderno',
      href: '/',
      icone: BookOpen,
      ativo: pathname === '/',
    },
    {
      nome: 'Quinzena',
      href: '/quinzenas',
      icone: CalendarRange,
      ativo: pathname.startsWith('/quinzenas'),
    },
    {
      nome: 'Clientes',
      href: '/clientes',
      icone: Users,
      ativo: pathname.startsWith('/clientes'),
    },
    {
      nome: 'Ajustes',
      href: '/configuracoes',
      icone: Settings,
      ativo: pathname.startsWith('/configuracoes'),
    },
  ];

  const handleVibrate = () => {
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25);
    }
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#121215]/95 backdrop-blur-md border-t border-[#27272A] px-2 py-1.5 max-w-lg mx-auto safe-area-bottom">
      <div className="grid grid-cols-4 gap-1">
        {rotas.map(rota => {
          const Icone = rota.icone;
          return (
            <Link
              key={rota.href}
              href={rota.href}
              onClick={handleVibrate}
              className={`flex flex-col items-center justify-center min-h-[56px] rounded-xl transition-all duration-150 active:scale-95 ${
                rota.ativo
                  ? 'bg-zinc-800/90 text-emerald-400 font-bold border border-zinc-700/60 shadow-inner'
                  : 'text-zinc-400 hover:text-zinc-200 active:bg-zinc-800/40'
              }`}
            >
              <Icone className={`w-5 h-5 mb-1 ${rota.ativo ? 'text-emerald-400' : 'text-zinc-400'}`} />
              <span className="text-[12px] tracking-wide">{rota.nome}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
