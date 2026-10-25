import type { CSSProperties } from 'react';

const paths: Record<string,string> = {
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  search:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  folder:'M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  identity:'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 5a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  website:'M3 5h18v14H3z M3 9h18 M7 7h.01 M10 7h.01 M9 13l-2 2 2 2 M15 13l2 2-2 2',
  competitors:'M2 20h20 M4 20V10h4v10 M10 20V4h4v16 M16 20v-7h4v7',
  keywords:'M14 3a7 7 0 1 0 7 7 7 7 0 0 0-7-7z M9 15l-7 7 M5 19l-2-2 M8 16l-2-2 M16 8h.01',
  content:'M4 3h12l4 4v14H4z M15 3v5h5 M8 12h8 M8 16h6',
  authority:'M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  plan:'M3 17l6-6 4 4 8-11 M15 4h6v6 M3 21h18',
  integrations:'M8 3v5 M16 3v5 M6 8h12v3a6 6 0 0 1-12 0z M12 17v4',
  analysis:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z',
  evidence:'M12 3l8 4v6c0 5-8 8-8 8s-8-3-8-8V7z M8 12l3 3 5-6',
  research:'M3 12h4l3-8 4 16 3-8h4',
  settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2',
  arrow:'M5 12h14 M13 6l6 6-6 6', chevron:'M9 5l7 7-7 7', plus:'M12 5v14 M5 12h14',
  refresh:'M20 7a9 9 0 1 0 1 9 M20 2v6h-6', download:'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2', check:'M5 12l4 4L20 5',
};
export function WorkspaceIcon({ name, size = 20, style }: { name: string; size?: number; style?: CSSProperties }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}><path d={paths[name] || paths.folder} /></svg>;
}
