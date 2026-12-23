'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  DatabaseBackup,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptIndianRupee,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  UserCheck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { APP_NAME } from '@gla-canteen/shared';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Avatar, Kbd } from '@/components/ui/controls';
import { Drawer, Popover } from '@/components/ui/overlay';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/ui/states';
import { apiFetch } from '@/lib/api-client';
import { getBasePath, stripBasePath } from '@/lib/paths';
import { NAV_GROUP_ORDER, NAV_ROUTES, getVisibleNavRoutes, type NavIconKey } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { CommandPalette, type PaletteCanteenItem, type PaletteStaffItem } from './command-palette';

const ICONS: Record<NavIconKey, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  canteens: Building2,
  catalog: Package,
  users: UserCheck,
  sales: ReceiptIndianRupee,
  supplies: Truck,
  stock: Boxes,
  staff: Users,
  payroll: Wallet,
  performance: BarChart3,
  alerts: Bell,
  audit: History,
  backups: DatabaseBackup,
  settings: Settings,
  account: UserCog,
};

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  manager: 'Manager',
} as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, signingOut, signOut } = useAuth();
  const router = useRouter();
  const rawPathname = usePathname() ?? '/';
  const pathname = stripBasePath(rawPathname, getBasePath());

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('gla_sidebar_collapsed') === '1';
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [canteens, setCanteens] = useState<PaletteCanteenItem[]>([]);
  const [staff, setStaff] = useState<PaletteStaffItem[]>([]);

  useEffect(() => {
    let active = true;
    async function loadQuickNavData() {
      try {
        const [cantRes, staffRes] = await Promise.all([
          apiFetch('/api/canteens?pageSize=50'),
          apiFetch('/api/staff?pageSize=50'),
        ]);
        if (!active) return;
        if (cantRes.ok) {
          const cantJson = (await cantRes.json().catch(() => ({}))) as {
            items?: PaletteCanteenItem[];
          };
          if (Array.isArray(cantJson.items)) {
            setCanteens(cantJson.items);
          }
        }
        if (staffRes.ok) {
          const staffJson = (await staffRes.json().catch(() => ({}))) as {
            staffPage?: { items?: PaletteStaffItem[] };
          };
          if (Array.isArray(staffJson.staffPage?.items)) {
            setStaff(staffJson.staffPage.items);
          }
        }
      } catch {
        // Optional quick-jump cache; ignore network errors
      }
    }
    void loadQuickNavData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('gla_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }

  const navItems = getVisibleNavRoutes(profile.role);

  const groupedNav = useMemo(
    () =>
      NAV_GROUP_ORDER.map((group) => ({
        group,
        items: navItems.filter((item) => item.group === group),
      })).filter((g) => g.items.length > 0),
    [navItems],
  );

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    if (pathname === '/') return [{ label: 'Overview' }];

    const canteenMatch = /^\/canteens\/([^/]+)\/(sales|stock|supplies)/.exec(pathname);
    if (canteenMatch) {
      const cid = canteenMatch[1] ?? '';
      const sec = canteenMatch[2] ?? 'sales';
      const cname = canteens.find((c) => c.id === cid)?.name ?? 'Canteen';
      return [
        { label: 'Overview', href: '/' },
        { label: 'Canteens', href: '/canteens' },
        { label: cname, href: `/canteens/${cid}/sales` },
        { label: sec.charAt(0).toUpperCase() + sec.slice(1) },
      ];
    }

    const matched = NAV_ROUTES.find(
      (r) => r.href !== '/' && (pathname === r.href || pathname.startsWith(`${r.href}/`)),
    );
    if (matched) {
      return [{ label: 'Overview', href: '/' }, { label: matched.label }];
    }
    return [{ label: 'Overview', href: '/' }, { label: pathname.replace('/', '') || 'Page' }];
  }, [canteens, pathname]);

  const activeCanteenId = useMemo(() => {
    const match = /^\/canteens\/([^/]+)/.exec(pathname);
    return match?.[1] ?? '';
  }, [pathname]);

  function renderNavLinks(isCompact: boolean, onNavigate?: () => void) {
    return (
      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3" aria-label="Primary navigation">
        {groupedNav.map((section) => (
          <div key={section.group} className="space-y-0.5">
            {!isCompact ? (
              <div className="px-2.5 pb-1 text-caption font-semibold uppercase tracking-wider text-[#99F6E4]/65">
                {section.group}
              </div>
            ) : (
              <div className="mx-2 my-1 h-px bg-white/10" aria-hidden="true" />
            )}
            {section.items.map((item) => {
              const Icon = ICONS[item.icon];
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={isCompact ? item.label : undefined}
                  onClick={onNavigate}
                  className={cn(
                    'group relative flex items-center gap-2.5 rounded-ds px-2.5 py-1.5 text-body font-medium transition-colors duration-fast ease-calm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-indicator/50',
                    isCompact && 'justify-center px-2',
                    isActive
                      ? 'bg-sidebar-hover text-white'
                      : 'text-white/75 hover:bg-sidebar-hover/80 hover:text-white',
                  )}
                >
                  {isActive && !isCompact ? (
                    <span
                      className="bg-sidebar-indicator absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-ds-full"
                      aria-hidden="true"
                    />
                  ) : null}
                  <Icon
                    className={cn(
                      'size-4 shrink-0 transition-colors duration-fast',
                      isActive
                        ? 'text-sidebar-indicator'
                        : 'text-sidebar-icon group-hover:text-white',
                    )}
                    aria-hidden="true"
                  />
                  {!isCompact ? <span className="truncate">{item.label}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    );
  }

  return (
    <div className="bg-web-canvas text-ink-primary min-h-screen md:flex md:h-screen md:gap-2.5 md:overflow-hidden md:p-2.5">
      {/* Desktop collapsible deep-teal sidebar */}
      <aside
        className={cn(
          'bg-sidebar hidden shrink-0 rounded-ds-lg border border-sidebar-hover transition-[width] duration-normal ease-calm md:flex md:h-full md:flex-col md:overflow-hidden',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className="flex h-full flex-col">
          <div
            className={cn(
              'bg-sidebar-logo flex h-12 shrink-0 items-center border-b border-white/10 px-3',
              collapsed ? 'justify-center' : 'justify-between',
            )}
          >
            <Link
              href="/"
              className="flex items-center gap-2 rounded-ds font-semibold tracking-tight text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-indicator/50"
            >
              <ShieldCheck className="text-sidebar-indicator size-5 shrink-0" aria-hidden="true" />
              {!collapsed ? <span className="truncate text-body-strong">{APP_NAME}</span> : null}
            </Link>
            {!collapsed ? (
              <button
                type="button"
                aria-label="Collapse sidebar"
                onClick={toggleCollapsed}
                className="rounded-ds p-1 text-white/70 transition-colors duration-fast hover:bg-sidebar-hover hover:text-white focus-visible:ring-2 focus-visible:ring-sidebar-indicator/50"
              >
                <PanelLeftClose className="size-4" />
              </button>
            ) : null}
          </div>

          {renderNavLinks(collapsed)}

          <div className="bg-sidebar-logo/60 shrink-0 border-t border-white/10 p-2.5">
            {collapsed ? (
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={toggleCollapsed}
                className="flex w-full items-center justify-center rounded-ds py-1.5 text-white/75 transition-colors duration-fast hover:bg-sidebar-hover hover:text-white"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-ds px-2 py-1">
                <span className="text-caption text-white/70">Press Ctrl+K to jump</span>
                <kbd className="inline-flex h-5 items-center rounded-[4px] border border-white/20 bg-white/10 px-1.5 font-sans text-caption font-medium text-white/90">
                  ⌘K
                </kbd>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile slide-over navigation sheet */}
      <Drawer
        open={mobileOpen}
        onOpenChange={setMobileOpen}
        title={APP_NAME}
        description={`${profile.name} • ${ROLE_LABELS[profile.role]}`}
        widthClass="max-w-xs"
      >
        <div className="-m-5 bg-sidebar min-h-full">
          {renderNavLinks(false, () => setMobileOpen(false))}
        </div>
      </Drawer>

      {/* Separate Main Page Panel (white top bar + tinted #F3F7F7 scrollable page) */}
      <div className="bg-web-canvas flex min-w-0 flex-1 flex-col md:h-full md:overflow-hidden md:rounded-ds-lg md:border md:border-web-border">
        {/* Slim 48px White Top Bar with 2px teal-to-emerald bottom accent gradient */}
        <header className="bg-canvas/95 relative sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-3 px-4 backdrop-blur-xs md:px-6">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px]"
            style={{ background: 'linear-gradient(90deg, #0F766E 0%, #10B981 100%)' }}
          />
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-ds p-1.5 text-ink-secondary hover:bg-subtle hover:text-ink-primary focus-visible:ring-2 focus-visible:ring-brand/30 md:hidden"
            >
              <Menu className="size-4" />
            </button>
            {collapsed ? (
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={toggleCollapsed}
                className="hidden rounded-ds p-1 text-ink-muted hover:bg-subtle hover:text-ink-primary focus-visible:ring-2 focus-visible:ring-brand/30 md:inline-flex"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            ) : null}
            <div className="hidden min-w-0 sm:block">
              <Breadcrumbs items={breadcrumbs} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search / Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search or jump to page"
              className="bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary flex h-8 items-center gap-2 rounded-ds-md border border-hairline px-2.5 text-small transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
            >
              <Search className="size-3.5 text-ink-secondary" aria-hidden="true" />
              <span className="hidden sm:inline">Search…</span>
              <Kbd className="hidden sm:inline-flex">Ctrl K</Kbd>
            </button>

            {/* Canteen Quick Switcher */}
            {canteens.length > 0 ? (
              <div className="hidden lg:block">
                <select
                  aria-label="Switch canteen workspace"
                  value={activeCanteenId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    if (!cid) return;
                    const secMatch = /^\/canteens\/[^/]+\/(sales|stock|supplies)/.exec(pathname);
                    const sec = secMatch?.[1] ?? 'sales';
                    router.push(`/canteens/${cid}/${sec}`);
                  }}
                  className="bg-canvas text-ink-primary focus-visible:border-brand focus-visible:ring-brand/25 h-8 rounded-ds-md border border-hairline px-2.5 text-small transition-colors duration-fast outline-none focus-visible:ring-2"
                >
                  <option value="">Jump to canteen…</option>
                  {canteens.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.is_locked ? '(Locked)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {/* User Menu */}
            <Popover
              open={userMenuOpen}
              onOpenChange={setUserMenuOpen}
              align="right"
              trigger={
                <button
                  type="button"
                  aria-label={`${profile.name} account menu`}
                  onClick={() => setUserMenuOpen((o) => !o)}
                  className="hover:bg-subtle flex items-center gap-2 rounded-ds-md border border-transparent px-1.5 py-1 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                >
                  <Avatar name={profile.name} size="sm" />
                  <span className="hidden max-w-28 truncate text-small font-medium text-ink-primary md:inline">
                    {profile.name}
                  </span>
                </button>
              }
            >
              <div className="w-60 p-2">
                <div className="border-b border-hairline px-2 pb-2">
                  <p className="truncate text-body-strong text-ink-primary">{profile.name}</p>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-caption text-ink-muted">
                      @{profile.username}
                    </span>
                    <Badge variant={profile.role === 'super_admin' ? 'accent' : 'info'}>
                      {ROLE_LABELS[profile.role]}
                    </Badge>
                  </div>
                </div>
                <div className="mt-1 space-y-0.5">
                  <Link
                    href="/account"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2 rounded-ds px-2 py-1.5 text-small text-ink-primary hover:bg-subtle"
                  >
                    <UserCog className="size-3.5 text-ink-muted" />
                    <span>Account & Password</span>
                  </Link>
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => {
                      setUserMenuOpen(false);
                      void signOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-ds px-2 py-1.5 text-left text-small text-status-danger-text hover:bg-status-danger-soft"
                  >
                    <LogOut className="size-3.5" />
                    <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
                  </button>
                </div>
              </div>
            </Popover>
          </div>
        </header>

        {/* Centered max-w-1280px Page Content (24px padding) */}
        <main id="main-content" className="flex-1 overflow-x-hidden md:overflow-y-auto">
          <div className="mx-auto w-full max-w-[1280px] p-6">{children}</div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        role={profile.role}
        canteens={canteens}
        staff={staff}
      />
    </div>
  );
}
