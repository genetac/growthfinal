import Link from 'next/link';
import type { ReactNode } from 'react';

export type WorkArea = 'studio' | 'leads' | 'calls' | 'workspace' | 'admin';

// The standalone work areas, in the order work usually moves: plan, find, answer calls, build, manage.
const AREAS: ReadonlyArray<{ id: WorkArea; href: string; label: string }> = [
  { id: 'studio', href: '/studio', label: 'Studio' },
  { id: 'leads', href: '/leads', label: 'Leads' },
  { id: 'calls', href: '/voice-desk', label: 'Voice desk' },
  { id: 'workspace', href: '/app', label: 'Module workspace' },
  { id: 'admin', href: '/admin', label: 'Admin' },
];

/**
 * The header of the standalone pages: the mark with the page name, the page's own controls (children),
 * and the same work-area links on every page, with the current one marked.
 */
export function AppBar({ area, title, className, children }: {
  area: WorkArea;
  title: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={className ? `gx-appbar ${className}` : 'gx-appbar'}>
      <Link href="/studio" className="gx-appbar-brand" aria-label={`Growthfinal ${title}`}>
        <span aria-hidden="true">G</span>
        <strong>{title}</strong>
      </Link>
      {children}
      <nav className="gx-area-nav" aria-label="Work areas">
        {AREAS.map(item => (
          <Link key={item.id} href={item.href} aria-current={item.id === area ? 'page' : undefined}>{item.label}</Link>
        ))}
      </nav>
    </header>
  );
}
