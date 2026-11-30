import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  LayoutDashboard,
  ListChecks,
  Menu,
  Plus,
  Target,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api, todayISO } from './api';
import { AnalyticsView } from './components/AnalyticsView';
import { DashboardView } from './components/DashboardView';
import { FoodLibraryView } from './components/FoodLibraryView';
import { MealLedgerView } from './components/MealLedgerView';
import { QuickLogModal } from './components/QuickLogModal';
import { TargetsView } from './components/TargetsView';
import type { DashboardSummary, MealLog } from './types';

type NavTab = 'dashboard' | 'ledger' | 'library' | 'targets' | 'analytics';

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Today (Home)', icon: LayoutDashboard },
  { id: 'ledger', label: 'Food Log', icon: ListChecks },
  { id: 'library', label: 'Foods & Outcomes', icon: BookOpen },
  { id: 'targets', label: 'Daily Goals', icon: Target },
  { id: 'analytics', label: 'Reports', icon: BarChart3 },
];

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<MealLog | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await api.getDashboard(selectedDate);
      setDashboard(res);
    } finally {
      setLoadingDash(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshKey]);

  const triggerRefresh = () => {
    setRefreshKey((k) => k + 1);
  };

  const openNewLogModal = () => {
    setEditingLog(null);
    setModalOpen(true);
  };

  const openEditLogModal = (log: MealLog) => {
    setEditingLog(log);
    setModalOpen(true);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-slate-950">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white">NutriLedger</div>
              <div className="text-[11px] text-slate-400">Diet Expense Tracker</div>
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1 text-slate-400 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4">
          <button
            onClick={openNewLogModal}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-xs hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Quick Log Meal
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {dashboard && (
          <div className="m-3 rounded-xl border border-slate-800 bg-slate-800/50 p-3.5 text-xs">
            <div className="font-semibold text-slate-300">Today&apos;s Budget</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-base font-bold text-white tabular-nums">
                {dashboard.totals.calories.toFixed(0)} kcal
              </span>
              <span className="text-slate-400">/ {dashboard.target.calories.toFixed(0)}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full rounded-full bg-emerald-400"
                style={{
                  width: `${Math.min((dashboard.totals.calories / dashboard.target.calories) * 100, 100)}%`,
                }}
              />
            </div>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-bold text-slate-900">NutriLedger</span>
          <button
            onClick={openNewLogModal}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            + Log
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8">
          {activeTab === 'dashboard' &&
            (loadingDash || !dashboard ? (
              <div className="py-16 text-center text-sm text-slate-400">Loading dashboard...</div>
            ) : (
              <DashboardView
                data={dashboard}
                selectedDate={selectedDate}
                onDateChange={setSelectedDate}
                onRefresh={triggerRefresh}
                onQuickLog={openNewLogModal}
                onEditLog={openEditLogModal}
              />
            ))}

          {activeTab === 'ledger' && (
            <MealLedgerView
              onQuickLog={openNewLogModal}
              onEditLog={openEditLogModal}
              onChanged={triggerRefresh}
              refreshKey={refreshKey}
            />
          )}

          {activeTab === 'library' && <FoodLibraryView onLogged={triggerRefresh} />}

          {activeTab === 'targets' && <TargetsView onUpdated={triggerRefresh} />}

          {activeTab === 'analytics' && <AnalyticsView refreshKey={refreshKey} />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-md lg:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const shortLabel =
            item.id === 'dashboard'
              ? 'Today'
              : item.id === 'ledger'
                ? 'Log'
                : item.id === 'library'
                  ? 'Foods'
                  : item.id === 'targets'
                    ? 'Goals'
                    : 'Reports';
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                active ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Floating "Add Meal I Just Had" Icon Button (always accessible from any page/scroll) */}
      <button
        type="button"
        onClick={openNewLogModal}
        title="Add meal I just had"
        aria-label="Add meal I just had"
        className="no-print fixed right-4 bottom-20 z-40 flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xl ring-4 ring-emerald-500/20 transition hover:scale-105 hover:bg-emerald-500 active:scale-95 lg:right-6 lg:bottom-6 lg:px-5 lg:py-3.5"
      >
        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
          <UtensilsCrossed className="h-3.5 w-3.5" />
        </span>
        <span>+ Add Meal</span>
      </button>

      <QuickLogModal
        isOpen={modalOpen}
        defaultDate={selectedDate}
        editingLog={editingLog}
        onClose={() => setModalOpen(false)}
        onSaved={triggerRefresh}
      />
    </div>
  );
}

export default App;
