import React, { useState } from 'react';
import {
  Bike,
  ClipboardList,
  Cross,
  LogOut,
  Package,
  User,
  Users,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { AccountView } from './components/AccountView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrdersView } from './components/OrdersView';
import { ProductsView } from './components/ProductsView';
import { RidersView } from './components/RidersView';
import { StaffView } from './components/StaffView';
import { ErrorBanner } from './components/StateViews';
import { AuthProvider, useAuth } from './context/AuthContext';

type TabId = 'orders' | 'products' | 'riders' | 'staff' | 'account';

function OperatorShell() {
  const { status, isAdmin, email, connectionError, retryConnection, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>('orders');

  if (status !== 'authorized') {
    return <AuthScreen />;
  }

  const effectiveTab: TabId =
    activeTab === 'staff' && !isAdmin ? 'orders' : activeTab;

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    {
      id: 'orders',
      label: 'Orders',
      icon: <ClipboardList className="w-5 h-5" />,
    },
    {
      id: 'products',
      label: 'Products',
      icon: <Package className="w-5 h-5" />,
    },
    {
      id: 'riders',
      label: 'Riders',
      icon: <Bike className="w-5 h-5" />,
    },
    ...(isAdmin
      ? [
          {
            id: 'staff' as const,
            label: 'Staff',
            icon: <Users className="w-5 h-5" />,
          },
        ]
      : []),
    {
      id: 'account',
      label: 'Account',
      icon: <User className="w-5 h-5" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAF9] text-slate-900 flex flex-col">
      {/* Compact Sticky Top App Bar (56px) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Cross className="w-4 h-4" />
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900">
              Techno Pharmacy Operator
            </span>
          </div>

          {/* Zone 2: Desktop Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[40px] px-1 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  effectiveTab === item.id
                    ? 'border-emerald-700 text-emerald-800'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Header Action */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden lg:inline text-xs font-medium text-slate-500 max-w-[180px] truncate">
              {email}
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-red-700 bg-slate-100 hover:bg-red-50 rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area (padded above fixed mobile bottom nav) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10 space-y-5">
        {connectionError && (
          <ErrorBanner
            title="Connection issue"
            message={connectionError}
            onRetry={() => void retryConnection()}
          />
        )}

        {effectiveTab === 'orders' && <OrdersView />}
        {effectiveTab === 'products' && <ProductsView />}
        {effectiveTab === 'riders' && <RidersView />}
        {effectiveTab === 'staff' && isAdmin && <StaffView />}
        {effectiveTab === 'account' && <AccountView />}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div
          className={`grid h-16 items-center ${
            navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {navItems.map((item) => {
            const active = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-emerald-700 font-semibold'
                    : 'text-slate-500 hover:text-slate-900 font-medium'
                }`}
              >
                {item.icon}
                <span className="text-[11px] leading-none tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <OperatorShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
