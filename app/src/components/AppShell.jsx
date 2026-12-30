import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LayoutGrid, LogOut, Settings, UsersRound } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { SETTINGS, findNavItem, homeItem, navFor, tabBarFor } from './nav.js';
import { Logo } from './Logo.jsx';
import LanguageSwitch from './LanguageSwitch.jsx';
import AlertBell from './alerts/AlertBell.jsx';
import AlertPrompt from './alerts/AlertPrompt.jsx';
import InstallPrompt from './install/InstallPrompt.jsx';
import { Drawer, Menu, PageSkeleton } from './ui/index.js';

function NavItem({ item, label }) {
  const Icon = item.icon;
  return (
    <NavLink to={item.path} end={item.path === '/'} className="nav__link">
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </NavLink>
  );
}

/** The full menu: used in the desktop sidebar and in the phone "More" sheet. */
function NavList() {
  const { t } = useI18n();
  const { access } = useAuth();
  const home = homeItem(access);
  // Each person sees only the sections that are open for them.
  return (
    <nav className="nav" aria-label={t('nav.main')}>
      {home && <NavItem item={home} label={t(`nav.${home.key}`)} />}
      {navFor(access).map((group) => (
        <div className="nav__group" key={group.key}>
          <p className="nav__heading">{t(`nav.groups.${group.key}`)}</p>
          {group.items.map((item) => (
            <NavItem key={item.key} item={item} label={t(`nav.${item.key}`)} />
          ))}
        </div>
      ))}
    </nav>
  );
}

function CompanyChip() {
  const { t } = useI18n();
  const { company, role } = useAuth();
  return (
    <div className="company-chip">
      <span className="company-chip__name">{company?.name}</span>
      <span className="company-chip__role">{t(`roles.${role || 'office'}`)}</span>
    </div>
  );
}

function initials(name, email) {
  const source = (name || email || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : source.slice(0, 2);
  return letters.toUpperCase();
}

function UserMenu() {
  const { t } = useI18n();
  const { user, membership, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const name = membership?.full_name || user?.user_metadata?.full_name || '';
  return (
    <Menu
      header={
        <>
          <p className="menu__name">{name || user?.email}</p>
          <p className="menu__email" dir="ltr">
            {user?.email}
          </p>
        </>
      }
      items={[
        ...(isAdmin ? [{ label: t('team.title'), icon: UsersRound, onSelect: () => navigate('/settings/team') }] : []),
        { label: t('nav.settings'), icon: Settings, onSelect: () => navigate('/settings') },
        { divider: true },
        { label: t('common.signOut'), icon: LogOut, onSelect: signOut, tone: 'danger', flip: true },
      ]}
      trigger={(props) => (
        <button type="button" className="user-btn" aria-label={t('common.account')} {...props}>
          <span className="avatar" aria-hidden="true">
            {initials(name, user?.email)}
          </span>
          <span className="user-btn__name">{name.split(' ')[0]}</span>
          <ChevronDown size={16} className="user-btn__chev" aria-hidden="true" />
        </button>
      )}
    />
  );
}

export default function AppShell() {
  const { t } = useI18n();
  const { company, access, checkAccess } = useAuth();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  // Close the phone menu after moving to another page, and start each page at the top.
  // Opening a page is also the moment to notice that someone changed what this person may open.
  useEffect(() => {
    setMoreOpen(false);
    window.scrollTo({ top: 0 });
    checkAccess();
  }, [location.pathname, checkAccess]);

  const home = homeItem(access);
  const current = findNavItem(location.pathname, home);
  // When everything a person can open fits in the tab bar, Settings is the last tab instead of "More".
  const everything = navFor(access).reduce((n, g) => n + g.items.length, home ? 1 : 0);
  const tabs = tabBarFor(access);
  const fits = everything <= tabs.length;
  const bar = fits ? [...tabs, SETTINGS] : tabs;
  const inTabBar = bar.some((i) => i.path === current?.path);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar__top">
          <Logo />
        </div>
        <NavList />
        <div className="sidebar__bottom">
          <NavItem item={SETTINGS} label={t('nav.settings')} />
          <CompanyChip />
        </div>
      </aside>

      <div className="shell__main">
        <header className="topbar">
          <span className="topbar__company">{company?.name}</span>
          <span className="topbar__title">{current ? t(`nav.${current.key}`) : ''}</span>
          <div className="topbar__end">
            <AlertBell />
            <LanguageSwitch />
            <UserMenu />
          </div>
        </header>

        <main className="content">
          <div className="page" key={location.pathname}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {/* Phones: iPhone-style tab bar at the bottom */}
      <nav className="tabbar" aria-label={t('nav.main')}>
        {bar.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.key} to={item.path} end={item.path === '/'} className="tabbar__item">
              <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
              <span>{t(`nav.short.${item.key}`)}</span>
            </NavLink>
          );
        })}
        {!fits && (
          <button
            type="button"
            className={`tabbar__item${!inTabBar && current ? ' active' : ''}`}
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
          >
            <LayoutGrid size={22} strokeWidth={1.7} aria-hidden="true" />
            <span>{t('common.more')}</span>
          </button>
        )}
      </nav>

      <Drawer open={moreOpen} onClose={() => setMoreOpen(false)} title={t('common.more')}>
        <div className="more-sheet">
          <NavList />
          <div className="sidebar__bottom">
            <NavItem item={SETTINGS} label={t('nav.settings')} />
            <CompanyChip />
          </div>
        </div>
      </Drawer>

      {/* Phones and tablets: "Add to home screen", and after that "Turn on notifications" */}
      <InstallPrompt />
      <AlertPrompt />
    </div>
  );
}
