import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import NavLinks from "@/components/NavLinks";
import UserMenu from "@/components/UserMenu";
import { getUser } from "@/lib/session";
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

export const viewport: Viewport = { themeColor: "#1F3F2A" };

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getUser();
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="bg-forest-900 text-white">
          <nav className="mx-auto flex max-w-7xl items-center gap-6 px-4 py-2.5 sm:px-6">
            <Link href="/" className="shrink-0">
              <Image src="/brand/logo-on-dark.svg" alt="NextAid" width={110} height={32} priority />
            </Link>
            {user ? (
              <>
                <NavLinks />
                <UserMenu name={user.name} email={user.email} />
              </>
            ) : (
              <Link href="/sign-in" className="ml-auto rounded-md px-3 py-1.5 text-sm font-medium hover:bg-white/10">
                Sign in
              </Link>
            )}
          </nav>
        </header>
        <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
          {children}
        </main>
      </body>
    </html>
  );
}
