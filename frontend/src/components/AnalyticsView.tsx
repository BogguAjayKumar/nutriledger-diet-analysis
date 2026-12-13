import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Printer, TrendingUp } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, todayISO } from '../api';
import { DateInput } from './DateInput';
import { formatDateDMY, formatDateShortDM } from '../utils/dateFormat';
import type { AnalyticsReport, DailyTarget } from '../types';

interface Props {
  refreshKey: number;
}

type DiagramSection = 'all' | 'targets' | 'trends' | 'breakdown';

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
  const [target, setTarget] = useState<DailyTarget | null>(null);
  const [section, setSection] = useState<DiagramSection>('all');

  const loadReport = useCallback(async () => {
    const [res, tgt] = await Promise.all([
      api.getReports(startDate, endDate),
      api.getTargets(),
    ]);
    setReport(res);
    setTarget(tgt);
  }, [startDate, endDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport, refreshKey]);

  const setQuickRange = (days: number) => {
    setStartDate(shiftDays(today, -(days - 1)));
    setEndDate(today);
  };

  const radarData = useMemo(() => {
    if (!report || !target) return [];
    const pct = (val: number, tgt: number) =>
      tgt > 0 ? Math.min(150, Math.round((val / tgt) * 100)) : 0;
    return [
      { metric: 'Calories', actual: pct(report.averages.calories, target.calories), target: 100 },
      { metric: 'Protein', actual: pct(report.averages.protein_g, target.protein_g), target: 100 },
      { metric: 'Carbs', actual: pct(report.averages.carbs_g, target.carbs_g), target: 100 },
      { metric: 'Fat', actual: pct(report.averages.fat_g, target.fat_g), target: 100 },
      { metric: 'Fiber', actual: pct(report.averages.fiber_g, target.fiber_g), target: 100 },
      { metric: 'Water', actual: pct(report.average_water_ml, target.water_ml), target: 100 },
    ];
  }, [report, target]);

  const targetVsActualBars = useMemo(() => {
    if (!report || !target) return [];
    return [
      { name: 'Protein (g)', avg: report.averages.protein_g, target: target.protein_g },
      { name: 'Carbs (g)', avg: report.averages.carbs_g, target: target.carbs_g },
      { name: 'Fat (g)', avg: report.averages.fat_g, target: target.fat_g },
      { name: 'Fiber (g)', avg: report.averages.fiber_g, target: target.fiber_g },
      { name: 'Sugar (g)', avg: report.averages.sugar_g, target: target.sugar_g },
    ];
  }, [report, target]);

  const stackedMacroSeries = useMemo(() => {
    if (!report) return [];
    return report.daily_series.map((d) => ({
      log_date: d.log_date,
      protein_kcal: Math.round(d.protein_g * 4),
      carbs_kcal: Math.round(d.carbs_g * 4),
      fat_kcal: Math.round(d.fat_g * 9),
      calories: d.calories,
      water_ml: d.water_ml,
      weight_kg: d.weight_kg,
    }));
  }, [report]);

  if (!report) {
    return <div className="py-12 text-center text-sm text-slate-400">Generating diagrammatical analysis...</div>;
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all' as DiagramSection, label: 'All Diagrams' },
            { id: 'targets' as DiagramSection, label: 'Targets & Macros' },
            { id: 'trends' as DiagramSection, label: 'Trends & Weight' },
            { id: 'breakdown' as DiagramSection, label: 'Foods & Sources' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                section === t.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-medium">
            {[7, 14, 30].map((d) => (
              <button
                key={d}
                onClick={() => setQuickRange(d)}
                className="rounded-lg px-2.5 py-1 text-slate-600 hover:bg-white"
              >
                {d}D
              </button>
            ))}
          </div>
          <DateInput
            ariaLabel="Report start date"
            value={startDate}
            onChange={setStartDate}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <DateInput
            ariaLabel="Report end date"
            value={endDate}
            onChange={setEndDate}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => api.downloadCsv(startDate, endDate)}
            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Period KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Active Days', value: `${report.days_logged}`, sub: `${report.total_entries} meals` },
          { label: 'Avg Calories', value: `${report.averages.calories.toFixed(0)}`, sub: 'kcal / day' },
          { label: 'Avg Protein', value: `${report.averages.protein_g.toFixed(1)}g`, sub: 'per day' },
          { label: 'Avg Fat', value: `${report.averages.fat_g.toFixed(1)}g`, sub: `${report.averages.saturated_fat_g.toFixed(1)}g sat` },
          { label: 'Avg Fiber', value: `${report.averages.fiber_g.toFixed(1)}g`, sub: `${report.averages.sugar_g.toFixed(1)}g sugar` },
          { label: 'Avg Water', value: `${Math.round(report.average_water_ml)} ml`, sub: `${Math.round(report.averages.sodium_mg)}mg Na` },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-slate-500">{k.label}</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{k.value}</div>
            <div className="text-[11px] text-slate-400">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* TARGETS & MACROS DIAGRAMS */}
      {(section === 'all' || section === 'targets') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Target Attainment Radar (% of Daily Goal)
              </h3>
              <span className="text-[11px] text-slate-400">100% = Target Match</span>
            </div>
            <div className="mt-2 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis dataKey="metric" fontSize={12} />
                  <PolarRadiusAxis angle={30} domain={[0, 140]} fontSize={10} />
                  <Radar
                    name="Daily Target (100%)"
                    dataKey="target"
                    stroke="#94a3b8"
                    fill="#cbd5e1"
                    fillOpacity={0.2}
                  />
                  <Radar
                    name="Your Daily Avg (%)"
                    dataKey="actual"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.45}
                  />
                  <Legend />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Daily Average vs. Target Comparison (g/day)
            </h3>
            <div className="mt-2 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={targetVsActualBars} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="avg" name="Your Daily Avg" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="target" name="Target Goal/Cap" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* TRENDS & HYDRATION DIAGRAMS */}
      {(section === 'all' || section === 'trends') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Daily Calorie Intake vs. Target Line
              </h3>
              {target && (
                <span className="text-[11px] font-semibold text-emerald-700">
                  Target: {target.calories} kcal
                </span>
              )}
            </div>
            <div className="mt-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={report.daily_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="log_date" tickFormatter={formatDateShortDM} fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip labelFormatter={(v) => formatDateDMY(String(v))} />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="calories"
                    name="Calories (kcal)"
                    stroke="#0f766e"
                    fill="#a7f3d0"
                    strokeWidth={2}
                  />
                  {target && (
                    <ReferenceLine
                      y={target.calories}
                      stroke="#f59e0b"
                      strokeDasharray="4 4"
                      label={{ value: 'Target', position: 'insideTopRight', fontSize: 10, fill: '#b45309' }}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Stacked Macro Energy Composition (kcal/day)
            </h3>
            <div className="mt-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stackedMacroSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="log_date" tickFormatter={formatDateShortDM} fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip labelFormatter={(v) => formatDateDMY(String(v))} />
                  <Legend />
                  <Bar dataKey="protein_kcal" stackId="m" name="Protein kcal" fill="#10b981" />
                  <Bar dataKey="carbs_kcal" stackId="m" name="Carbs kcal" fill="#3b82f6" />
                  <Bar dataKey="fat_kcal" stackId="m" name="Fat kcal" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Hydration (ml) &amp; Body Weight (kg) Trend
            </h3>
            <div className="mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={report.daily_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="log_date" tickFormatter={formatDateShortDM} fontSize={11} />
                  <YAxis yAxisId="left" fontSize={11} />
                  <YAxis yAxisId="right" orientation="right" domain={['auto', 'auto']} fontSize={11} />
                  <Tooltip labelFormatter={(v) => formatDateDMY(String(v))} />
                  <Legend />
                  <Bar yAxisId="left" dataKey="water_ml" name="Water (ml)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  {target && (
                    <ReferenceLine yAxisId="left" y={target.water_ml} stroke="#0284c7" strokeDasharray="4 4" />
                  )}
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="weight_kg"
                    name="Weight (kg)"
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* BREAKDOWN DIAGRAMS */}
      {(section === 'all' || section === 'breakdown') && (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Source Split</h3>
              <div className="mt-2 h-48">
                {report.by_source.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No meals logged in range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={report.by_source} dataKey="calories" nameKey="name" innerRadius={40} outerRadius={68}>
                        {report.by_source.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Calories by Meal Slot</h3>
              <div className="mt-2 h-48">
                {report.by_meal_slot.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No meals logged in range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={report.by_meal_slot} dataKey="calories" nameKey="name" innerRadius={40} outerRadius={68}>
                        {report.by_meal_slot.map((_, i) => (
                          <Cell key={i} fill={COLORS[(i + 2) % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Calories by Food Group</h3>
              <div className="mt-2 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.by_food_group} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" fontSize={10} />
                    <YAxis type="category" dataKey="name" width={100} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="calories" name="Calories" fill="#0ea5e9" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Top Calorie Contributors</h3>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {report.top_calorie_foods.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">No meals logged in this period yet.</div>
                ) : (
                  report.top_calorie_foods.map((item) => (
                    <div key={item.food_name} className="flex items-center justify-between py-2">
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
              <h3 className="text-sm font-semibold text-slate-900">Automated Period Insights</h3>
              <div className="mt-3 space-y-2">
                {report.insights.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">Log meals across days to generate insights.</div>
                ) : (
                  report.insights.map((ins, i) => (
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
                      <div className="flex items-center gap-1.5 font-semibold">
                        <TrendingUp className="h-3.5 w-3.5" />
                        {ins.title}
                      </div>
                      <div className="text-xs opacity-90">{ins.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
