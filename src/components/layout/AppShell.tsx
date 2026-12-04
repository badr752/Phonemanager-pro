import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Boxes,
  ArrowLeftRight,
  Truck,
  Users,
  ShieldCheck,
  Wallet,
  FileBarChart,
  Building2,
  History,
  Settings,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  Wifi,
  WifiOff,
  RefreshCw,
  Smartphone,
  Wrench,
  FileBadge,
  Calculator,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useStore } from '../../contexts/StoreContext';
import { useOffline } from '../../contexts/OfflineContext';
import { LanguageCode } from '../../types/database';

export const AppShell: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { profile, stores, isSuperAdmin, can, signOut } = useAuth();
  const { lang, setLang, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const { activeStoreId, setActiveStoreId } = useStore();
  const { isOnline, pendingSales, syncPendingSales, syncing } = useOffline();

  const navItems = [
    { to: '/', icon: LayoutDashboard, label: t('dashboard'), show: true },
    { to: '/pos', icon: ShoppingCart, label: t('pos'), show: can('pos.sell') },
    { to: '/sales-returns', icon: RotateCcw, label: t('salesReturns'), show: can('pos.sell') || can('pos.refund') },
    { to: '/orders', icon: ShoppingBag, label: t('onlineOrders'), show: can('pos.sell') },
    { to: '/products', icon: Package, label: t('products'), show: true },
    { to: '/inventory', icon: Boxes, label: t('inventory'), show: true },
    { to: '/transfers', icon: ArrowLeftRight, label: t('transfers'), show: can('transfers.request') || can('transfers.approve') },
    { to: '/purchases', icon: Truck, label: t('purchases'), show: can('purchases.view') },
    { to: '/customers-suppliers', icon: Users, label: t('customersSuppliers'), show: can('customers.manage') || can('suppliers.manage') },
    { to: '/repairs', icon: Wrench, label: t('repairs'), show: true },
    { to: '/used-buybacks', icon: FileBadge, label: t('usedBuybacks'), show: true },
    { to: '/warranties', icon: ShieldCheck, label: t('warranties'), show: can('warranties.manage') },
    { to: '/cash-register', icon: Calculator, label: t('cashRegister'), show: can('pos.sell') || can('finance.view') },
    { to: '/financials', icon: Wallet, label: t('financials'), show: can('finance.view') },
    { to: '/reports', icon: FileBarChart, label: t('reports'), show: can('finance.view') || can('inventory.manage') },
    { to: '/employees', icon: Building2, label: t('employees'), show: isSuperAdmin || can('employees.manage') },
    { to: '/audit-logs', icon: History, label: t('auditLogs'), show: isSuperAdmin || can('audit.view') },
    { to: '/settings', icon: Settings, label: t('settings'), show: isSuperAdmin },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 start-0 z-40 w-64 bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800 transform transition-transform duration-200 lg:static lg:translate-x-0 flex flex-col no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full lg:rtl:translate-x-0'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <img src="/logo.jpg" alt="MyPhone Oued Amlile" className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-sm" />
            <div>
              <div className="font-bold text-sm leading-tight">{t('appName')}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{lang === "ar" ? "د.م. • متعدد المتاجر" : "MAD • Multi-Store"}</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`
              }
            >
              <item.icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            <div className="text-xs font-semibold truncate">{profile?.full_name}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {lang === 'ar' ? (({ super_admin: 'المدير العام', admin: 'مدير', store_manager: 'مدير المتجر', cashier: 'بائع / كاشير', accountant: 'محاسب' } as Record<string, string>)[profile?.role_code || ''] || profile?.role_code) : profile?.role_code?.replace('_', ' ')}
            </div>
          </div>
          <button
            onClick={signOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between gap-3 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <select
              value={activeStoreId}
              onChange={(e) => setActiveStoreId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium max-w-[220px]"
            >
              {isSuperAdmin && <option value="ALL">{t('allStores')}</option>}
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            {/* Offline / Sync Indicator */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isOnline ? t('online') : t('offline')}</span>
            </div>

            {pendingSales.length > 0 && (
              <button
                onClick={() => syncPendingSales()}
                disabled={!isOnline || syncing}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300 text-xs font-medium hover:bg-brand-100 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>
                  {pendingSales.length} {t('pendingSync')}
                </span>
              </button>
            )}

            {/* Language Switcher */}
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as LanguageCode)}
              className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold uppercase"
              aria-label="Language"
            >
              <option value="ar">عربي</option>
              <option value="fr">FR</option>
              <option value="en">EN</option>
            </select>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
