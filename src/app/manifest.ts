import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'FretePipa — Controle de Fretes e Auditoria',
    short_name: 'FretePipa',
    description: 'Sistema PWA Offline-First para controle de transbordo e conciliação de fretes em Praia da Pipa (Tibau do Sul - RN)',
    start_url: '/',
    display: 'standalone',
    background_color: '#09090B',
    theme_color: '#09090B',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}
