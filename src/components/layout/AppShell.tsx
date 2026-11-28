'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  ArrowDownLeft,
  ArrowUpRight,
  ReceiptText,
  GitFork,
  AlertTriangle,
  Percent,
  Wallet,
  CalendarDays,
  FileBarChart2,
  Bell,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  MoreHorizontal,
  HandCoins,
  Send,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const NAV_GROUPS = [
  {
    group: 'Main Navigation',
    items: [
      { href: '/', label: 'Home', icon: LayoutDashboard },
      { href: '/people', label: 'People', icon: Users },
      { href: '/borrowings', label: 'Money Taken', icon: ArrowDownLeft },
      { href: '/lendings', label: 'Money Given', icon: ArrowUpRight },
      { href: '/transactions', label: 'History', icon: ReceiptText },
      { href: '/money-rotation', label: 'Money Flow', icon: GitFork },
      { href: '/repayment-requests', label: 'Money Requests', icon: AlertTriangle },
    ],
  },
  {
    group: 'Additional',
    items: [
      { href: '/interest', label: 'Interest', icon: Percent },
      { href: '/cash-flow', label: 'Cash Flow', icon: Wallet },
      { href: '/calendar', label: 'Calendar', icon: CalendarDays },
      { href: '/reports', label: 'Reports', icon: FileBarChart2 },
      { href: '/reminders', label: 'Reminders', icon: Bell },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function AppShell({
  children,
  title,
  subtitle,
  actions,
}: {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('cashloop-theme');
    const isDark =
      saved === 'dark' ||
      (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches);
    setDark(isDark);
    document.documentElement.classList.toggle('dark', isDark);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('cashloop-theme', next ? 'dark' : 'light');
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    toast.success('Signed out securely');
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col border-r border-[var(--border-subtle)] bg-[#0F172A] text-slate-100 transition-all duration-200 shrink-0 sticky top-0 h-screen',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-slate-800/80">
          {!collapsed && (
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-[#10B981] flex items-center justify-center font-bold text-slate-950 text-sm shadow-sm">
                CL
              </div>
              <div>
                <div className="font-semibold text-sm tracking-tight text-white">CashLoop</div>
                <div className="text-[10px] text-slate-400">Track. Manage. Control.</div>
              </div>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5">
          {NAV_GROUPS.map((section) => (
            <div key={section.group} className="space-y-1">
              {!collapsed && (
                <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {section.group}
                </div>
              )}
              {section.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-all duration-150',
                      active
                        ? 'bg-[#10B981]/15 text-[#10B981] shadow-xs'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                      collapsed && 'justify-center px-2'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800/80 space-y-1">
          <button
            type="button"
            onClick={toggleTheme}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer',
              collapsed && 'justify-center px-2'
            )}
          >
            {dark ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
            {!collapsed && <span>{dark ? 'Light Mode' : 'Dark Mode'}</span>}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className={cn(
              'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs text-red-400 hover:bg-red-950/40 cursor-pointer',
              collapsed && 'justify-center px-2'
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/90 backdrop-blur-md px-4 md:px-6 h-16">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-lg border border-[var(--border-subtle)] text-[var(--text-primary)]"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              {title && <h1 className="text-base md:text-lg font-semibold tracking-tight truncate">{title}</h1>}
              {subtitle && <p className="text-xs text-[var(--text-muted)] truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actions}
            <button
              type="button"
              onClick={toggleTheme}
              className="md:hidden p-2 rounded-lg border border-[var(--border-subtle)]"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Drawer ("More") */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-slate-950/60 backdrop-blur-xs flex">
          <div className="w-72 bg-[#0F172A] text-slate-100 h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="font-semibold text-base">CashLoop</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 space-y-4">
              {NAV_GROUPS.map((section) => (
                <div key={section.group} className="space-y-1">
                  <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {section.group}
                  </div>
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium',
                          active ? 'bg-[#10B981]/20 text-[#10B981]' : 'text-slate-300'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-red-400 border-t border-slate-800 pt-3"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Mobile Add Transaction Menu Sheet */}
      {addSheetOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-slate-950/60 backdrop-blur-xs flex items-end">
          <div className="w-full rounded-t-2xl bg-[var(--bg-card)] border-t border-[var(--border-subtle)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">Record Money Action</span>
              <button type="button" onClick={() => setAddSheetOpen(false)}>
                <X className="h-5 w-5 text-[var(--text-muted)]" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Link
                href="/borrowings"
                onClick={() => setAddSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
              >
                <ArrowDownLeft className="h-4 w-4 text-[var(--text-primary)]" />
                Take Money
              </Link>
              <Link
                href="/lendings"
                onClick={() => setAddSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
              >
                <ArrowUpRight className="h-4 w-4 text-[#10B981]" />
                Give Money
              </Link>
              <Link
                href="/lendings"
                onClick={() => setAddSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
              >
                <HandCoins className="h-4 w-4 text-[#10B981]" />
                Receive Money
              </Link>
              <Link
                href="/borrowings"
                onClick={() => setAddSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
              >
                <Send className="h-4 w-4 text-[#EF4444]" />
                Return Money
              </Link>
              <Link
                href="/transactions"
                onClick={() => setAddSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
              >
                <Plus className="h-4 w-4 text-[#10B981]" />
                Add My Own Money
              </Link>
              <Link
                href="/transactions"
                onClick={() => setAddSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] p-3 font-medium"
              >
                <Wallet className="h-4 w-4 text-[#EF4444]" />
                Personal Withdrawal
              </Link>
            </div>
          </div>
          <div className="fixed inset-0 -z-10" onClick={() => setAddSheetOpen(false)} />
        </div>
      )}

      {/* Mobile Compact Bottom Navigation Bar: Home, People, Add, History, More */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-card)]/95 backdrop-blur-md px-2 h-16 flex items-center justify-around">
        <Link
          href="/"
          className={cn(
            'flex flex-col items-center gap-0.5 text-[10px] font-medium px-2 py-1',
            pathname === '/' ? 'text-[#10B981]' : 'text-[var(--text-muted)]'
          )}
        >
          <LayoutDashboard className="h-4 w-4" />
          <span>Home</span>
        </Link>
        <Link
          href="/people"
          className={cn(
            'flex flex-col items-center gap-0.5 text-[10px] font-medium px-2 py-1',
            pathname.startsWith('/people') ? 'text-[#10B981]' : 'text-[var(--text-muted)]'
          )}
        >
          <Users className="h-4 w-4" />
          <span>People</span>
        </Link>

        <button
          type="button"
          onClick={() => setAddSheetOpen(true)}
          className="flex items-center justify-center -mt-6 h-12 w-12 rounded-full bg-[#10B981] text-white shadow-lg shadow-emerald-500/30 border-4 border-[var(--bg-app)] cursor-pointer"
          aria-label="Add Transaction"
        >
          <Plus className="h-6 w-6" />
        </button>

        <Link
          href="/transactions"
          className={cn(
            'flex flex-col items-center gap-0.5 text-[10px] font-medium px-2 py-1',
            pathname.startsWith('/transactions') ? 'text-[#10B981]' : 'text-[var(--text-muted)]'
          )}
        >
          <ReceiptText className="h-4 w-4" />
          <span>History</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center gap-0.5 text-[10px] font-medium px-2 py-1 text-[var(--text-muted)] cursor-pointer"
        >
          <MoreHorizontal className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
