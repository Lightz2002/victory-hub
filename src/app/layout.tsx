import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bill Split",
  description: "Track shared bills and who owes whom between groups",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <Link href="/">Dashboard</Link>
          <Link href="/bills">Bills</Link>
          <Link href="/bills/new">New bill</Link>
          <Link href="/payments">Payments</Link>
          <Link href="/payments/new">New payment</Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
