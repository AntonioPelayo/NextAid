import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NextAid",
  description: "Nutrition logging and planning for endurance athletes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="border-b border-black/10 dark:border-white/10">
          <nav className="mx-auto max-w-5xl flex items-center gap-6 px-4 py-3">
            <Link href="/" className="font-semibold">
              NextAid
            </Link>
            <Link href="/workouts" className="text-sm hover:underline">
              Workouts
            </Link>
            <Link href="/plans" className="text-sm hover:underline">
              Plans
            </Link>
            <Link href="/nutrition" className="text-sm hover:underline">
              Nutrition
            </Link>
          </nav>
        </header>
        <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
