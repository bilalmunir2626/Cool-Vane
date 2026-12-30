import {
  LayoutDashboard,
  UserPlus,
  Users,
  Wrench,
  CalendarDays,
  ClipboardList,
  Package,
  Receipt,
  Wallet,
  ReceiptText,
  ChartColumn,
  Settings,
} from 'lucide-react';

// Sidebar order. Each item's "key" is used for its label (nav.<key>) and description (pages.<key>).
// "section" is what must be switched on for a person to see it (lib/access.js).
export const DASHBOARD = { key: 'dashboard', path: '/', icon: LayoutDashboard };
export const MY_JOBS = { key: 'myJobs', path: '/', icon: ClipboardList }; // technicians: their first page
export const SETTINGS = { key: 'settings', path: '/settings', icon: Settings };

export const NAV_GROUPS = [
  {
    key: 'sales',
    items: [
      { key: 'leads', path: '/leads', icon: UserPlus, section: 'leads' },
      { key: 'customers', path: '/customers', icon: Users, section: 'customers' },
    ],
  },
  {
    key: 'operations',
    items: [
      { key: 'jobs', path: '/jobs', icon: Wrench, section: 'jobs' },
      { key: 'dispatch', path: '/dispatch', icon: CalendarDays, section: 'jobs' },
      { key: 'parts', path: '/parts', icon: Package, section: 'parts' },
    ],
  },
  {
    key: 'money',
    items: [
      { key: 'invoices', path: '/invoices', icon: Receipt, section: 'invoices' },
      { key: 'expenses', path: '/expenses', icon: ReceiptText, section: 'expenses' },
      // Salaries are private: only the owner, admins, and people it was switched on for.
      { key: 'payroll', path: '/payroll', icon: Wallet, section: 'payroll' },
      // Reports show salaries and the whole company's profit: the same.
      { key: 'reports', path: '/reports', icon: ChartColumn, section: 'reports' },
    ],
  },
];

export const SECTIONS = NAV_GROUPS.flatMap((g) => g.items);

// Sections that are built. The rest show a "Coming soon" page for now.
const BUILT = new Set(['leads', 'customers', 'jobs', 'dispatch', 'invoices', 'parts', 'payroll', 'expenses', 'reports']);
export const PLACEHOLDER_PAGES = SECTIONS.filter((i) => !BUILT.has(i.key));

const byKey = Object.fromEntries(SECTIONS.map((i) => [i.key, i]));

/** The first page: the dashboard, or for technicians their own jobs. null when a person has nothing for the dashboard. */
export function homeItem(access) {
  if (access.isTechnician) return MY_JOBS;
  return access.can('jobs', 'invoices', 'reports') ? DASHBOARD : null;
}

/** The menu for one person: groups with nothing left in them are not shown. */
export function navFor(access) {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => access.can(i.section)) })).filter((g) => g.items.length > 0);
}

// Phones: the first page and the 3 sections a person uses most are in the bottom tab bar. The rest is under "More".
const MOST_USED = ['leads', 'jobs', 'dispatch', 'invoices', 'expenses', 'reports', 'customers', 'parts', 'payroll'];
export function tabBarFor(access) {
  const home = homeItem(access);
  const sections = MOST_USED.map((key) => byKey[key]).filter((i) => access.can(i.section));
  return [home, ...sections].filter(Boolean).slice(0, 4);
}

/** Whether a person may open an address like "/jobs?job=…". */
export function canOpen(access, to) {
  const path = to.split('?')[0];
  const item = SECTIONS.find((i) => i.path === path);
  return !item || access.can(item.section);
}

/** Someone whose first page would be an empty dashboard starts on their first section instead. */
export function firstPath(access) {
  return homeItem(access) ? '/' : tabBarFor(access)[0]?.path || null;
}

const ALL = [DASHBOARD, ...SECTIONS, SETTINGS];
/** The menu item for a URL, e.g. '/jobs/123' -> Jobs. home: the person's first page (homeItem). */
export function findNavItem(pathname, home = DASHBOARD) {
  if (pathname === '/') return home;
  return ALL.filter((i) => i.path !== '/').find((i) => pathname === i.path || pathname.startsWith(`${i.path}/`)) || null;
}
