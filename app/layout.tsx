import './globals.css';
import 'highlight.js/styles/github-dark.css';

import type { Metadata } from 'next';
import GlobalSettingsProvider from '@/contexts/GlobalSettingsContext';
import { AuthProvider } from '@/contexts/AuthContext';
import Header from '@/components/layout/Header';

export const metadata: Metadata = {
  title: 'Claudable',
  description: 'Claudable Application',
  icons: {
    icon: '/Claudable_Icon.png',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-gray-50 text-gray-900 min-h-screen">
        <AuthProvider>
          <GlobalSettingsProvider>
            <Header />
            <main>{children}</main>
          </GlobalSettingsProvider>
        </AuthProvider>
      </body>
    </html>
  );
}