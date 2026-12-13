import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ListChecks,
  Menu,
  Plus,
  Target,
  UserCheck,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api, todayISO } from './api';
import { AnalyticsView } from './components/AnalyticsView';
import { DashboardView } from './components/DashboardView';
import { FoodLibraryView } from './components/FoodLibraryView';
import { LogMealView, type LogSubTab } from './components/LogMealView';
import { MealLedgerView } from './components/MealLedgerView';
import { QuickLogModal } from './components/QuickLogModal';
import { TargetsView } from './components/TargetsView';
import type { DashboardSummary, MealLog, UserProfileResponse } from './types';

type NavTab = 'dashboard' | 'log-meal' | 'ledger' | 'analytics' | 'targets' | 'library';

interface NavItem {
  id: NavTab;
  label: string;
  shortLabel: string;
  subtitle: string;
  group: 'tracking' | 'insights';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: "Today's Overview",
    shortLabel: 'Today',
    subtitle: 'Daily macros, hydration, weight & meals at a glance',
    group: 'tracking',
    icon: LayoutDashboard,
  },
  {
    id: 'log-meal',
    label: 'Photo & Log Meal',
    shortLabel: 'Photo/Log',
    subtitle: 'Identify food from photos, type a meal sentence, or build a custom plate mix',
    group: 'tracking',
    icon: Camera,
  },
  {
    id: 'ledger',
    label: 'Meal Ledger',
    shortLabel: 'Log',
    subtitle: 'Filterable itemized food history, duplicates & CSV export',
    group: 'tracking',
    icon: ListChecks,
  },
  {
    id: 'analytics',
    label: 'Visual Analytics',
    shortLabel: 'Charts',
    subtitle: 'Diagrammatical radar, target adherence, macro stacks & trend charts',
    group: 'insights',
    icon: BarChart3,
  },
  {
    id: 'targets',
    label: 'Profile & Targets',
    shortLabel: 'Goals',
    subtitle: 'Age, height & weight minimum target calculator and daily nutrition budgets',
    group: 'insights',
    icon: Target,
  },
  {
    id: 'library',
    label: 'Foods & Outcomes',
    shortLabel: 'Foods',
    subtitle: 'Regional dishes, custom recipes, saved combos & global packaged database',
    group: 'insights',
    icon: BookOpen,
  },
];

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [logSubTab, setLogSubTab] = useState<LogSubTab>('photo');
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [profileRes, setProfileRes] = useState<UserProfileResponse | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<MealLog | null>(null);

  const loadAppData = useCallback(async () => {
    try {
      const [dash, prof] = await Promise.all([
        api.getDashboard(selectedDate),
        api.getProfile().catch(() => null),
      ]);
      setDashboard(dash);
      if (prof) setProfileRes(prof);
    } finally {
      setLoadingDash(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadAppData();
  }, [loadAppData, refreshKey]);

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

  const navigateTo = (tab: NavTab, subTab?: LogSubTab) => {
    if (subTab) setLogSubTab(subTab);
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];
  const trackingNav = NAV_ITEMS.filter((n) => n.group === 'tracking');
  const insightsNav = NAV_ITEMS.filter((n) => n.group === 'insights');
  const mobileBottomNav = NAV_ITEMS.filter((n) =>
    ['dashboard', 'log-meal', 'analytics', 'ledger', 'targets'].includes(n.id)
  );

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        title={sidebarCollapsed ? item.label : undefined}
        onClick={() => navigateTo(item.id)}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
          active
            ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/30'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : ''}`} />
        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
      </button>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-100/70 text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Side Panel */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex flex-col bg-slate-900 text-slate-100 transition-all duration-200 lg:static lg:translate-x-0 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate text-base font-bold tracking-tight text-white">NutriLedger</div>
                <div className="truncate text-[11px] text-slate-400">Nutrition Workspace</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1 text-slate-400 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
          <button
            type="button"
            title={sidebarCollapsed ? 'Expand side panel' : 'Collapse side panel'}
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:block"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Primary Action */}
        <div className="p-3">
          <button
            type="button"
            onClick={() => navigateTo('log-meal', 'photo')}
            title="Scan Food Photo or Log Meal"
            className={`flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-2.5 text-sm font-semibold text-slate-950 shadow-xs transition hover:bg-emerald-400 ${
              sidebarCollapsed ? 'px-2' : ''
            }`}
          >
            <Camera className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Scan / Log Meal</span>}
          </button>
        </div>

        {/* Grouped Page Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-1">
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 pb-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                Daily Tracking
              </div>
            )}
            {trackingNav.map(renderNavButton)}
          </div>

          <div className="space-y-1">
            {!sidebarCollapsed && (
              <div className="px-3 pb-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                Analysis &amp; Targets
              </div>
            )}
            {insightsNav.map(renderNavButton)}
          </div>
        </nav>

        {/* Bottom Status Cards */}
        {!sidebarCollapsed && (
          <div className="space-y-2 border-t border-slate-800 p-3">
            <button
              type="button"
              onClick={() => navigateTo('targets')}
              className="w-full rounded-xl border border-slate-800 bg-slate-800/50 p-3 text-left text-xs transition hover:border-emerald-500/40"
            >
              <div className="flex items-center justify-between text-slate-300">
                <span className="flex items-center gap-1.5 font-semibold">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Body Profile
                </span>
                {profileRes?.calculation && (
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    BMI {profileRes.calculation.bmi}
                  </span>
                )}
              </div>
              {profileRes?.is_configured && profileRes.calculation ? (
                <div className="mt-1 text-[11px] text-slate-400">
                  Age {profileRes.profile.age} • {profileRes.profile.height_cm}cm •{' '}
                  {profileRes.profile.weight_kg}kg • Min{' '}
                  <strong className="text-white">{profileRes.calculation.minimum_calories} kcal</strong>
                </div>
              ) : (
                <div className="mt-1 text-[11px] text-amber-300">
                  Set Age, Height &amp; Weight →
                </div>
              )}
            </button>

            {dashboard && (
              <div className="rounded-xl border border-slate-800 bg-slate-800/40 p-3 text-xs">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="font-semibold text-slate-300">Today&apos;s Budget</span>
                  <span>
                    {Math.round((dashboard.totals.calories / Math.max(dashboard.target.calories, 1)) * 100)}%
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-sm font-bold text-white tabular-nums">
                    {dashboard.totals.calories.toFixed(0)} kcal
                  </span>
                  <span className="text-[11px] text-slate-400">/ {dashboard.target.calories.toFixed(0)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-700">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{
                      width: `${Math.min(
                        (dashboard.totals.calories / Math.max(dashboard.target.calories, 1)) * 100,
                        100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Main Content Area (Single Page View inside Viewport) */}
      <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        {/* Desktop & Mobile Top Page Header */}
        <header className="no-print flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-bold text-slate-900 sm:text-lg">{currentNav.label}</h1>
              <p className="hidden text-xs text-slate-500 sm:block">{currentNav.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigateTo('log-meal', 'photo')}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:flex"
            >
              <Camera className="h-3.5 w-3.5 text-emerald-600" />
              Photo ID
            </button>
            <button
              type="button"
              onClick={openNewLogModal}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Quick Log
            </button>
          </div>
        </header>

        {/* Dedicated Page Scroll Area */}
        <main className="flex-1 overflow-y-auto p-4 pb-24 sm:p-6 sm:pb-24 lg:p-6 lg:pb-6">
          <div className="mx-auto w-full max-w-7xl">
            {activeTab === 'dashboard' &&
              (loadingDash || !dashboard ? (
                <div className="py-16 text-center text-sm text-slate-400">Loading dashboard...</div>
              ) : (
                <DashboardView
                  data={dashboard}
                  selectedDate={selectedDate}
                  profileConfigured={Boolean(profileRes?.is_configured)}
                  onDateChange={setSelectedDate}
                  onRefresh={triggerRefresh}
                  onQuickLog={openNewLogModal}
                  onEditLog={openEditLogModal}
                  onNavigate={(tab, sub) => navigateTo(tab, sub)}
                />
              ))}

            {activeTab === 'log-meal' && (
              <LogMealView
                selectedDate={selectedDate}
                onDateChange={setSelectedDate}
                initialSubTab={logSubTab}
                onLogged={triggerRefresh}
              />
            )}

            {activeTab === 'ledger' && (
              <MealLedgerView
                onQuickLog={openNewLogModal}
                onEditLog={openEditLogModal}
                onChanged={triggerRefresh}
                refreshKey={refreshKey}
              />
            )}

            {activeTab === 'analytics' && <AnalyticsView refreshKey={refreshKey} />}

            {activeTab === 'targets' && <TargetsView onUpdated={triggerRefresh} />}

            {activeTab === 'library' && <FoodLibraryView onLogged={triggerRefresh} />}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-md lg:hidden">
        {mobileBottomNav.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[11px] font-medium transition ${
                active ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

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
