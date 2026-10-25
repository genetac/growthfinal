export type SharedComponentName = 'Sidebar' | 'Header' | 'DossierCard' | 'ScoreCard' | 'TaskBoard' | 'TaskDetail' | 'EvidenceCard' | 'ContentCalendar' | 'CompetitorComparison' | 'ReportViewer';
export interface NavigationItem { id: string; label: string; href: string; icon?: string; role?: 'all' | 'admin'; }
export const DASHBOARD_NAVIGATION: NavigationItem[] = [
  { id: 'dashboard', label: 'Dashboard', href: '/' },
  { id: 'businesses', label: 'Businesses', href: '/businesses' },
  { id: 'tasks', label: 'Tasks', href: '/tasks' },
  { id: 'content', label: 'Content', href: '/content' },
  { id: 'competitors', label: 'Competitors', href: '/competitors' },
  { id: 'reports', label: 'Reports', href: '/reports' },
  { id: 'settings', label: 'Settings', href: '/settings' },
];
