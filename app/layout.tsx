import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Compass — AI License Console",
  description: "Self-hosted console for AI tool licenses and per-developer usage.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <nav className="nav">
          <span className="brand">COMPASS</span>
          <Link href="/">Dashboard</Link>
          <Link href="/developers">Developers</Link>
          <Link href="/tools/claude">Claude</Link>
          <Link href="/tools/openai">OpenAI</Link>
          <Link href="/tools/copilot">Copilot</Link>
          <Link href="/audit">Audit</Link>
          <span style={{ flex: 1 }} />
          <span className="muted" style={{ fontSize: 11 }}>read-only · MVP-1</span>
        </nav>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
