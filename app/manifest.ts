import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SixthPhysics · IB, UK A-Level & NCUK IFY Physics Practice',
    short_name: 'SixthPhysics',
    description:
      '7,643 solver-verified Paper 1 MCQ and Paper 2 structured physics questions, deterministic diagrams, examiner mark schemes, and PDF mock papers for IB Physics (2025), UK A-Level Physics, and NCUK IFY Physics.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F4F6FB',
    theme_color: '#4F46E5',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/favicon.ico',
        sizes: '16x16 32x32 48x48',
        type: 'image/x-icon',
      },
    ],
  };
}
