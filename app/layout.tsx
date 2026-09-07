import type { Metadata } from 'next';
import './globals.css';
import './game.css';
import './manager.css';

export const metadata: Metadata = {
  title: 'Bible Party — The live Bible quiz show',
  description:
    'Your people. Your game show. Host Bible trivia on the big screen, join on your phone, and race for the crown.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
