import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SyncStatusHeader } from '@/components/SyncStatusHeader';
import { BottomNav } from '@/components/BottomNav';
import { PwaRegister } from '@/components/PwaRegister';
import { AuthGate } from '@/components/AuthGate';

export const metadata: Metadata = {
  title: 'FretePipa — Controle de Fretes e Auditoria',
  description: 'Sistema PWA Offline-First para controle de transbordo e conciliação de fretes em Praia da Pipa (Tibau do Sul - RN)',
  applicationName: 'FretePipa',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    apple: [
      { url: '/icon.svg', sizes: '180x180', type: 'image/svg+xml' },
    ],
    shortcut: '/icon.svg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'FretePipa',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#09090B',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className="dark bg-[#09090B]">
      <head>
        <link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any" />
        <link rel="apple-touch-icon" href="/icon.svg" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      </head>
      <body className="bg-[#09090B] text-[#FAFAFA] min-h-screen antialiased flex flex-col selection:bg-emerald-600 selection:text-white">
        <PwaRegister />
        <AuthGate>
          <div className="w-full max-w-lg mx-auto flex flex-col min-h-screen relative shadow-2xl bg-[#09090B] border-x border-[#1c1c20]">
            <SyncStatusHeader />
            <main className="flex-1 pb-24 px-3 pt-3">
              {children}
            </main>
            <BottomNav />
          </div>
        </AuthGate>
      </body>
    </html>
  );
}
