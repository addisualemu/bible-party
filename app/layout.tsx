import type { Metadata } from 'next';
import './globals.css';
import './game.css';

export const metadata: Metadata = {
  title: 'Bible Party — Bring everyone together',
  description:
    'A live Bible trivia game for your TV and everyone’s phone. Join a room, answer together, and celebrate what you know.',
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
