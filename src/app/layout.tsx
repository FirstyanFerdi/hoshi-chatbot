import type { Metadata } from "next";
import { Chivo_Mono, DotGothic16 } from "next/font/google";
import "./globals.css";

const chivoMono = Chivo_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-chivo-mono",
  display: "swap",
});

const dotGothic16 = DotGothic16({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-dot-gothic",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "HOSHI Chatbot (ホシ)",
  description:
    "Chatbot web multi-provider LLM dengan RAG lokal, agent tools, dan panel transparansi jejak proses.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${chivoMono.variable} ${dotGothic16.variable}`}>
      <body className="antialiased selection:bg-accent/25 selection:text-ink">
        {children}
      </body>
    </html>
  );
}
