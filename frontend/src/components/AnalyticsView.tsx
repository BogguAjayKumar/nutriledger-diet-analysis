import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, todayISO } from '../api';
import type { AnalyticsReport } from '../types';

interface Props {
  refreshKey: number;
}

const COLORS = ['#10b981', '#f97316', '#6366f1', '#0ea5e9', '#ec4899', '#eab308', '#14b8a6', '#8b5cf6'];

function shiftDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export const AnalyticsView: React.FC<Props> = ({ refreshKey }) => {
  const today = todayISO();
  const [startDate, setStartDate] = useState(shiftDays(today, -13));
  const [endDate, setEndDate] = useState(today);
  const [report, setReport] = useState<AnalyticsReport | null>(null);

  const loadReport = useCallback(async () => {
    const res = await api.getReports(startDate, endDate);
    setReport(res);
  }, [startDate, endDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport, refreshKey]);

  const setQuickRange = (days: number) => {
    setStartDate(shiftDays(today, -(days - 1)));
    setEndDate(today);
  };

  if (!report) {
    return <div className="py-12 text-center text-sm text-slate-400">Generating nutrition report...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analytics &amp; Nutrition Reports</h1>
          <p className="text-sm text-slate-500">
            Trends, nutrient gap insights, dining-out vs homemade share &amp; exportable reports
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                onClick={() => setQuickRange(d)}
                className="rounded-lg px-2.5 py-1 text-slate-600 hover:bg-slate-100"
              >
                {d}D
              </button>
            ))}
          </div>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={() => api.downloadCsv(startDate, endDate)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Period KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Active Days', value: `${report.days_logged}`, sub: `${report.total_entries} meals` },
          { label: 'Avg Calories', value: `${report.averages.calories.toFixed(0)}`, sub: 'kcal / day' },
          { label: 'Avg Protein', value: `${report.averages.protein_g.toFixed(1)}g`, sub: 'per day' },
          { label: 'Avg Fat', value: `${report.averages.fat_g.toFixed(1)}g`, sub: `${report.averages.saturated_fat_g.toFixed(1)}g sat` },
          { label: 'Avg Fiber', value: `${report.averages.fiber_g.toFixed(1)}g`, sub: `${report.averages.sugar_g.toFixed(1)}g sugar` },
          { label: 'Avg Water', value: `${Math.round(report.average_water_ml)} ml`, sub: `${Math.round(report.averages.sodium_mg)}mg Na` },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">{k.label}</div>
            <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{k.value}</div>
            <div className="text-xs text-slate-400">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Insights */}
      {report.insights.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            Automated Period Insights &amp; Nutrient Gaps
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {report.insights.map((ins, i) => (
              <div
                key={i}
                className={`rounded-xl border p-3 text-sm ${
                  ins.severity === 'danger'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : ins.severity === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : ins.severity === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-sky-200 bg-sky-50 text-sky-800'
                }`}
              >
                <div className="font-semibold">{ins.title}</div>
                <div className="text-xs opacity-90">{ins.message}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Daily Trend Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900">Daily Calories &amp; Macros Trend</h3>
        <div className="mt-4 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={report.daily_series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="log_date" tickFormatter={(v) => v.slice(5)} fontSize={12} />
              <YAxis yAxisId="left" fontSize={12} />
              <YAxis yAxisId="right" orientation="right" fontSize={12} />
              <Tooltip />
              <Legend />
              <Line yAxisId="left" type="monotone" dataKey="calories" name="Calories" stroke="#0f766e" strokeWidth={2.5} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="protein_g" name="Protein (g)" stroke="#10b981" strokeWidth={2} dot={false} />
              <Line yAxisId="right" type="monotone" dataKey="fat_g" name="Fat (g)" stroke="#f59e0b" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Source & Food Group Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Homemade vs. Eating Out vs. Packaged</h3>
          <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="h-52">
              {report.by_source.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  No meals logged in this date range yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={report.by_source} dataKey="calories" nameKey="name" innerRadius={45} outerRadius={75}>
                      {report.by_source.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="space-y-2 text-xs">
              {report.by_source.map((s, i) => (
                <div key={s.name} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="flex items-center gap-2 font-medium text-slate-800">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: COLORS[i % COLORS.length] }}
                    />
                    {s.name}
                  </span>
                  <span className="font-semibold text-slate-700 tabular-nums">
                    {s.calories} kcal ({s.percent_calories}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Calories by Food Group</h3>
          <div className="mt-4 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.by_food_group} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" width={115} fontSize={11} />
                <Tooltip />
                <Bar dataKey="calories" name="Calories" fill="#0ea5e9" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Contributors (Top Merchants equivalent) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Top Calorie Contributors</h3>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {report.top_calorie_foods.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No meals logged in this period yet.</div>
            ) : (
              report.top_calorie_foods.map((item) => (
                <div key={item.food_name} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-medium text-slate-900">{item.food_name}</div>
                    <div className="text-xs text-slate-500">
                      {item.times_logged}× logged • {item.food_group}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-slate-900">{item.total_calories} kcal</div>
                    <div className="text-xs text-slate-500">P {item.total_protein_g}g</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Top Fat Contributors</h3>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {report.top_fat_foods.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No meals logged in this period yet.</div>
            ) : (
              report.top_fat_foods.map((item) => (
                <div key={item.food_name} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-medium text-slate-900">{item.food_name}</div>
                    <div className="text-xs text-slate-500">
                      {item.times_logged}× logged • {item.food_group}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-amber-700">{item.total_fat_g}g fat</div>
                    <div className="text-xs text-slate-500">{item.total_calories} kcal</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
