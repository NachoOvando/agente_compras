import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Asistente de Compras',
  description:
    'Asistente conversacional (LLM + RAG) para prioridades de compra de insumos críticos.',
};

// viewport-fit=cover habilita env(safe-area-inset-*) para el notch y la barra
// de gestos del celular. No se bloquea el zoom (accesibilidad).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111a2c' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={plusJakartaSans.variable}>
      <body className="h-dvh overflow-hidden bg-background font-sans text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
