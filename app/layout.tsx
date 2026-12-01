import './welcome/module-scope.css';
import './welcome/module-explorer.css';
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./commercial-workspace.css";
import "./research/research.css";
import "./workspace-design.css";
import "./client-presentation.css";
import "./client-packages.css";
import "./services/services.css";
import "./welcome/welcome.css";
import "./welcome/alma-kit.css";
import "./welcome/delivery-guidance.css";
import "./admin/project-workspace.css";
import "./admin/module-lab.css";
import "./ui/architecture-map.css";
import "./welcome/plan-catalogue.css";
import "./connected-workspace.css";
import "./atlas/atlas.css";
import "./ui/case-bar.css";
import { WorkspaceNavigation } from './workspace-navigation';
import { runtimeValue } from "@/lib/runtime";
import { BOT_CHECK_META } from "@/lib/security-headers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  // The Turnstile site key is public by design; the secret key stays in the worker.
  const botCheckSiteKey = runtimeValue("GROWTH_OS_TURNSTILE_SITE_KEY");
  return {
    title: "Growth OS — Private Workspace",
    description:
      "Evidence-led SEO, GEO, website generation, content and authority operations for local businesses.",
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
    },
    ...(/^[0-9A-Za-z_-]{8,100}$/.test(botCheckSiteKey) ? { other: { [BOT_CHECK_META]: botCheckSiteKey } } : {}),
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
        <WorkspaceNavigation />
      </body>
    </html>
  );
}
