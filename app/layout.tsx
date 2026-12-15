import type { Metadata, Viewport } from 'next';
import { Cinzel, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-cinzel',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
});

export const viewport: Viewport = {
  themeColor: '#022C22',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'WachtWijzer • Slimme wachttijden & statistieken',
  description: 'Bekijk live wachttijden, statistieken en rustige momenten voor jouw favoriete pretpark.',
  icons: {
    icon: '/logo.jpeg',
    apple: '/logo.jpeg',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'WachtWijzer',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="nl" className={`${cinzel.variable} ${jakarta.variable}`}>
      <body className={`${jakarta.className} antialiased bg-[#F6F4EF] text-stone-800`}>
        {children}
      </body>
    </html>
  );
}
