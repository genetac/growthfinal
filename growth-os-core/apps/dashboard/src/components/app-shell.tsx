import Link from 'next/link';
import type { ReactNode } from 'react';
const nav = [['Scan','/businesses'],['Dossiers','/'],['Controls','/settings']];
export function AppShell({ children }: { children: ReactNode }) {
  return <div className="shell"><aside className="sidebar"><strong>Growth OS</strong><p>AI Growth Platform</p>{nav.map(([label,href])=><Link key={href} href={href}>{label}</Link>)}</aside><div className="main"><header className="header"><span>Unified SEO Intelligence</span><span>Authenticated tenant</span></header><main className="content">{children}</main></div></div>;
}
