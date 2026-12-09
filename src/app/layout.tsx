import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PortYield | Busan Maritime Trade Finance on Solana",
  description:
    "Stage 1 senior notes (6.00% target net APY) on manager-approved Busan ship-supply USD receivables. Hackathon demo with simulated data.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#06080D] font-sans text-[#E1E2EA] antialiased selection:bg-[#10E5A0]/20 selection:text-[#70FFC0]">
        {children}
      </body>
    </html>
  );
}
