import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Download, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { api, todayISO } from '../api';
import { DateInput } from './DateInput';
import { formatDateDMY } from '../utils/dateFormat';
import type { MealLog } from '../types';

interface Props {
  onQuickLog: () => void;
  onEditLog: (log: MealLog) => void;
  onChanged: () => void;
  refreshKey: number;
}

const SLOTS = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const SOURCES = ['All', 'Homemade', 'Eating Out', 'Packaged'];
const GROUPS = [
  'All',
  'Protein & Dairy',
  'Grains & Breads',
  'Vegetables',
  'Fruits',
  'Oils & Fats',
  'Beverages',
  'Snacks & Sweets',
  'Mixed Meals',
];

function shiftDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export const MealLedgerView: React.FC<Props> = ({
  onQuickLog,
  onEditLog,
  onChanged,
  refreshKey,
}) => {
  const today = todayISO();
  const [startDate, setStartDate] = useState(shiftDays(today, -13));
  const [endDate, setEndDate] = useState(today);
  const [mealSlot, setMealSlot] = useState('All');
  const [sourceTag, setSourceTag] = useState('All');
  const [foodGroup, setFoodGroup] = useState('All');
  const [search, setSearch] = useState('');
  const [logs, setLogs] = useState<MealLog[]>([]);
  const [loading, setLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listLogs({
        start_date: startDate,
        end_date: endDate,
        meal_slot: mealSlot,
        source_tag: sourceTag,
        food_group: foodGroup,
        q: search || undefined,
      });
      setLogs(res);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, mealSlot, sourceTag, foodGroup, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, refreshKey]);

  const totals = useMemo(() => {
    return logs.reduce(
      (acc, l) => ({
        calories: acc.calories + l.calories,
        protein_g: acc.protein_g + l.protein_g,
        carbs_g: acc.carbs_g + l.carbs_g,
        fat_g: acc.fat_g + l.fat_g,
        sugar_g: acc.sugar_g + l.sugar_g,
        sodium_mg: acc.sodium_mg + l.sodium_mg,
      }),
      { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, sugar_g: 0, sodium_mg: 0 }
    );
  }, [logs]);

  const handleDuplicate = async (id: number) => {
    await api.duplicateLog(id, today);
    onChanged();
    loadLogs();
  };

  const handleDelete = async (id: number) => {
    await api.deleteLog(id);
    onChanged();
    loadLogs();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Meal Ledger</h1>
          <p className="text-sm text-slate-500">
            Zoho Expense-style itemized log with auto-tags, source filtering &amp; 1-click duplicate
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => api.downloadCsv(startDate, endDate)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            onClick={onQuickLog}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Log Meal
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search food, tag, or note..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-sm"
          />
        </div>
        <DateInput
          ariaLabel="Filter start date"
          value={startDate}
          onChange={setStartDate}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
        />
        <DateInput
          ariaLabel="Filter end date"
          value={endDate}
          onChange={setEndDate}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
        />
        <select
          value={mealSlot}
          onChange={(e) => setMealSlot(e.target.value)}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
        >
          {SLOTS.map((s) => (
            <option key={s} value={s}>
              Slot: {s}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <select
            value={sourceTag}
            onChange={(e) => setSourceTag(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
          >
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'Source: All' : s}
              </option>
            ))}
          </select>
          <select
            value={foodGroup}
            onChange={(e) => setFoodGroup(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
          >
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {g === 'All' ? 'Group: All' : g}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Date / Slot</th>
                <th className="px-4 py-3">Food &amp; Auto-Tags</th>
                <th className="px-4 py-3">Source / Group</th>
                <th className="px-4 py-3 text-right">Calories</th>
                <th className="px-4 py-3 text-right">Protein</th>
                <th className="px-4 py-3 text-right">Carbs</th>
                <th className="px-4 py-3 text-right">Fat</th>
                <th className="px-4 py-3 text-right">Sugar / Na</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Loading meal entries...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No meal entries match these filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-800">{formatDateDMY(log.log_date)}</div>
                      <div className="text-xs text-slate-500">{log.meal_slot}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {log.photo_url && (
                          <img
                            src={log.photo_url}
                            alt={log.food_name}
                            className="h-9 w-9 rounded-lg border border-slate-200 object-cover"
                          />
                        )}
                        <div>
                          <div className="font-medium text-slate-900">
                            {log.food_name}{' '}
                            <span className="text-xs font-normal text-slate-500">
                              ({log.servings} {log.serving_unit})
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {log.tags.slice(0, 4).map((t) => (
                              <span
                                key={t}
                                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                  t === 'High Sugar' || t === 'High Sodium' || t === 'Eating Out'
                                    ? 'bg-amber-50 text-amber-700'
                                    : t === 'High Protein' || t === 'High Fiber'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${
                          log.source_tag === 'Homemade'
                            ? 'bg-emerald-50 text-emerald-700'
                            : log.source_tag === 'Eating Out'
                              ? 'bg-orange-50 text-orange-700'
                              : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {log.source_tag}
                      </span>
                      <div className="mt-0.5 text-xs text-slate-500">{log.food_group}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {log.calories}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 tabular-nums">
                      {log.protein_g}g
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                      {log.carbs_g}g
                    </td>
                    <td className="px-4 py-3 text-right text-amber-700 tabular-nums">
                      {log.fat_g}g
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-slate-500 tabular-nums">
                      <div>{log.sugar_g}g sug</div>
                      <div>{log.sodium_mg}mg Na</div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          title="Duplicate to Today"
                          onClick={() => handleDuplicate(log.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-700"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          title="Edit"
                          onClick={() => onEditLog(log)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          title="Delete"
                          onClick={() => handleDelete(log.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {logs.length > 0 && (
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-800">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-xs uppercase">
                    Filtered Totals ({logs.length} entries)
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{totals.calories.toFixed(0)} kcal</td>
                  <td className="px-4 py-3 text-right text-emerald-700 tabular-nums">
                    {totals.protein_g.toFixed(1)}g
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{totals.carbs_g.toFixed(1)}g</td>
                  <td className="px-4 py-3 text-right text-amber-700 tabular-nums">
                    {totals.fat_g.toFixed(1)}g
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-600 tabular-nums">
                    {totals.sugar_g.toFixed(1)}g / {totals.sodium_mg.toFixed(0)}mg
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
