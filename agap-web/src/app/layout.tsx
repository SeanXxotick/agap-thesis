import type { Metadata, Viewport } from "next";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agap — Bulacan Pre-Storm Rescue Staging & Routing DSS",
  description:
    "Decision support system for flood-scenario pre-positioning and routing of rescue vehicles in Bulacan Province.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-slate-200 selection:text-slate-900">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
