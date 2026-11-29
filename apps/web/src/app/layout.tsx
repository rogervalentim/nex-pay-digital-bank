import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';

import { AuthProvider } from '@/components/providers/auth-provider';

import './globals.css';

export const metadata: Metadata = {
  title: { default: 'NexPay Backoffice', template: '%s · NexPay Backoffice' },
  description: 'Portal interno de compliance e crédito do NexPay.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <AuthProvider>{children}</AuthProvider>
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
