import {
  LayoutDashboard,
  UserPlus,
  Users,
  Wrench,
  CalendarDays,
  Package,
  Receipt,
  Wallet,
  ReceiptText,
  ChartColumn,
  Settings,
} from 'lucide-react';

// Sidebar order. Each item's "key" is used for its label (nav.<key>) and description (pages.<key>).
export const DASHBOARD = { key: 'dashboard', path: '/', icon: LayoutDashboard };
export const SETTINGS = { key: 'settings', path: '/settings', icon: Settings };

export const NAV_GROUPS = [
  {
    key: 'sales',
    items: [
      { key: 'leads', path: '/leads', icon: UserPlus },
      { key: 'customers', path: '/customers', icon: Users },
    ],
  },
  {
    key: 'operations',
    items: [
      { key: 'jobs', path: '/jobs', icon: Wrench },
      { key: 'dispatch', path: '/dispatch', icon: CalendarDays },
      { key: 'parts', path: '/parts', icon: Package },
    ],
  },
  {
    key: 'money',
    items: [
      // Invoices are for the office: technicians don't see them.
      { key: 'invoices', path: '/invoices', icon: Receipt, roles: ['owner', 'admin', 'office'] },
      { key: 'expenses', path: '/expenses', icon: ReceiptText },
      { key: 'payroll', path: '/payroll', icon: Wallet },
      { key: 'reports', path: '/reports', icon: ChartColumn },
    ],
  },
];

export const SECTIONS = NAV_GROUPS.flatMap((g) => g.items);

// Sections that are built. The rest show a "Coming soon" page for now.
const BUILT = new Set(['leads', 'customers', 'jobs', 'dispatch', 'invoices']);
export const PLACEHOLDER_PAGES = SECTIONS.filter((i) => !BUILT.has(i.key));

// Phones: the 4 sections in the bottom tab bar. Everything else is under "More".
const byKey = Object.fromEntries(SECTIONS.map((i) => [i.key, i]));
export const TAB_BAR = [DASHBOARD, byKey.leads, byKey.jobs, byKey.dispatch];

/** Can this role open the section? Items without "roles" are for everyone. */
export function canSee(item, role) {
  return !item.roles || item.roles.includes(role);
}

/** The menu for one role: groups with nothing left in them are not shown. */
export function navFor(role) {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canSee(i, role)) })).filter((g) => g.items.length > 0);
}

const ALL = [DASHBOARD, ...SECTIONS, SETTINGS];
/** The menu item for a URL, e.g. '/jobs/123' -> Jobs. */
export function findNavItem(pathname) {
  if (pathname === '/') return DASHBOARD;
  return ALL.filter((i) => i.path !== '/').find((i) => pathname === i.path || pathname.startsWith(`${i.path}/`)) || null;
}
