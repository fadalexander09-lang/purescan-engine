import { basePath } from '../lib/base';
import './globals.css';
import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans_Arabic, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--jakarta' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['500', '600'], variable: '--plex' });
const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '600', '700'],
  variable: '--arabic',
  preload: false,
});

export const metadata: Metadata = {
  title: 'PureScan — Ingredient audit workbench',
  description:
    'Compare label and database ingredients, review safety deductions and inspect nutrition facts.',
  manifest: basePath + '/manifest.webmanifest',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body className={[sans.variable, mono.variable, arabic.variable].join(' ')}>{children}</body>
    </html>
  );
}
