import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  ScanEye,
  Sparkles,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type { MealSlot, PhotoFoodCandidate, PhotoIdentifyResponse, SourceTag } from '../types';

interface Props {
  selectedDate: string;
  mealSlot: MealSlot;
  sourceTag: SourceTag;
  onLogged: (summaryMsg?: string) => void;
}

const VISION_KEY_STORAGE = 'nutriledger_vision_api_key';
const VISION_PROVIDER_STORAGE = 'nutriledger_vision_provider';

export const PhotoIdentifyPanel: React.FC<Props> = ({
  selectedDate,
  mealSlot,
  sourceTag,
  onLogged,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [hint, setHint] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<PhotoIdentifyResponse | null>(null);
  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([]);
  const [servingsMap, setServingsMap] = useState<Record<number, number>>({});

  // Optional AI Vision key settings
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [visionProvider, setVisionProvider] = useState<string>(
    () => localStorage.getItem(VISION_PROVIDER_STORAGE) || 'auto'
  );
  const [apiKey, setApiKey] = useState<string>(
    () => localStorage.getItem(VISION_KEY_STORAGE) || ''
  );

  useEffect(() => {
    return () => {
      if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const runIdentify = async (file: File, customHint: string) => {
    setAnalyzing(true);
    setError(null);
    try {
      const res = await api.identifyPhoto(file, customHint, visionProvider, apiKey);
      setResult(res);
      const initialServings: Record<number, number> = {};
      res.candidates.forEach((c, i) => {
        initialServings[i] = c.servings || 1;
      });
      setServingsMap(initialServings);
      // Pre-select the top confident match (or top matches if AI Vision / hint matched)
      if (res.method !== 'local_visual' || customHint.trim()) {
        setSelectedIndexes(res.candidates.slice(0, 3).map((_, i) => i));
      } else if (res.candidates.length > 0) {
        setSelectedIndexes([0]);
      } else {
        setSelectedIndexes([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze meal photo.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFilePicked = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file (JPG, PNG, WEBP, or GIF).');
      return;
    }
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setLocalPreviewUrl(URL.createObjectURL(file));
    setSelectedFile(file);
    runIdentify(file, hint);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          handleFilePicked(file);
          break;
        }
      }
    }
  };

  const toggleSelect = (idx: number) => {
    setSelectedIndexes((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const selectedCandidates = useMemo(() => {
    if (!result) return [];
    return selectedIndexes
      .map((idx) => {
        const cand = result.candidates[idx];
        if (!cand) return null;
        const baseServings = Math.max(cand.servings || 1, 0.1);
        const currentServings = servingsMap[idx] ?? baseServings;
        const ratio = currentServings / baseServings;
        return {
          ...cand,
          servings: currentServings,
          calories: +(cand.calories * ratio).toFixed(1),
          protein_g: +(cand.protein_g * ratio).toFixed(1),
          carbs_g: +(cand.carbs_g * ratio).toFixed(1),
          fat_g: +(cand.fat_g * ratio).toFixed(1),
          saturated_fat_g: +(cand.saturated_fat_g * ratio).toFixed(1),
          fiber_g: +(cand.fiber_g * ratio).toFixed(1),
          sugar_g: +(cand.sugar_g * ratio).toFixed(1),
          sodium_mg: +(cand.sodium_mg * ratio).toFixed(0),
        } as PhotoFoodCandidate;
      })
      .filter((x): x is PhotoFoodCandidate => Boolean(x));
  }, [result, selectedIndexes, servingsMap]);

  const totalSummary = useMemo(() => {
    return selectedCandidates.reduce(
      (acc, c) => ({
        calories: +(acc.calories + c.calories).toFixed(1),
        protein_g: +(acc.protein_g + c.protein_g).toFixed(1),
        carbs_g: +(acc.carbs_g + c.carbs_g).toFixed(1),
        fat_g: +(acc.fat_g + c.fat_g).toFixed(1),
        fiber_g: +(acc.fiber_g + c.fiber_g).toFixed(1),
      }),
      { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }
    );
  }, [selectedCandidates]);

  const handleLogSelected = async () => {
    if (!result || selectedCandidates.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      for (const item of selectedCandidates) {
        await api.createLog({
          log_date: selectedDate,
          meal_slot: mealSlot,
          food_name: item.food_name,
          food_item_id: item.matched_food_id,
          servings: item.servings,
          serving_unit: item.serving_unit,
          source_tag: sourceTag,
          food_group: item.category,
          calories: item.calories,
          protein_g: item.protein_g,
          carbs_g: item.carbs_g,
          fat_g: item.fat_g,
          saturated_fat_g: item.saturated_fat_g,
          fiber_g: item.fiber_g,
          sugar_g: item.sugar_g,
          sodium_mg: item.sodium_mg,
          notes: `Identified from photo (${result.method === 'local_visual' ? 'Visual Scan' : 'AI Vision'})`,
          photo_url: result.photo_url,
        });
      }
      const names = selectedCandidates.map((c) => `${c.servings}× ${c.food_name}`).join(', ');
      onLogged(`Logged from photo: ${names} (+${totalSummary.calories} kcal)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save logged meal');
    } finally {
      setSaving(false);
    }
  };

  const saveVisionSettings = () => {
    localStorage.setItem(VISION_KEY_STORAGE, apiKey.trim());
    localStorage.setItem(VISION_PROVIDER_STORAGE, visionProvider);
    setShowAiSettings(false);
    if (selectedFile) runIdentify(selectedFile, hint);
  };

  return (
    <div onPaste={handlePaste} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ScanEye className="h-4 w-4 text-emerald-600" />
            Food Photo Identification
          </h3>
          <p className="text-xs text-slate-500">
            Upload, snap, drop, or paste (Ctrl+V) a meal photo to detect dishes, nutrition &amp; attach the photo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAiSettings((v) => !v)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
          {apiKey ? 'AI Vision Key Set ✓' : 'Optional AI Vision Key'}
        </button>
      </div>

      {showAiSettings && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="font-semibold text-slate-800">
            Optional Cloud Vision AI (Gemini / OpenAI)
          </div>
          <p className="mt-0.5 text-slate-500">
            Works offline by default with Built-in Visual Plate Scanner. Add a Gemini or OpenAI key for deep photo dish recognition.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <select
              value={visionProvider}
              onChange={(e) => setVisionProvider(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
            >
              <option value="auto">Auto-detect Key</option>
              <option value="gemini">Google Gemini Flash</option>
              <option value="openai">OpenAI GPT-4o mini</option>
              <option value="local">Built-in Offline Only</option>
            </select>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste API key (stored locally in browser)"
              className="min-w-56 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5"
            />
            <button
              type="button"
              onClick={saveVisionSettings}
              className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
            >
              Save &amp; Re-scan
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Upload / Drop / Camera Area */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilePicked(e.dataTransfer.files?.[0]);
          }}
          className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center transition hover:border-emerald-400 lg:col-span-5"
        >
          {localPreviewUrl ? (
            <div className="w-full space-y-3">
              <img
                src={localPreviewUrl}
                alt="Meal preview"
                className="mx-auto max-h-56 w-full rounded-xl border border-slate-200 object-cover"
              />
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Change Photo
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Camera
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 py-6">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <Camera className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Drop a meal photo here or paste (Ctrl+V)
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Supports JPG, PNG, WEBP — identifies curries, rice, roti, dosa, salads &amp; packaged foods
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Photo
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Take Photo
                </button>
              </div>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleFilePicked(e.target.files?.[0])}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handleFilePicked(e.target.files?.[0])}
            className="hidden"
          />
        </div>

        {/* Right Side: Hint Refine + Detected Dishes */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex gap-2">
            <input
              type="text"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="Optional hint to refine scan (e.g., '2 dosa sambar', 'butter chicken naan')..."
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={!selectedFile || analyzing}
              onClick={() => selectedFile && runIdentify(selectedFile, hint)}
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              {analyzing ? 'Scanning...' : 'Identify'}
            </button>
          </div>

          {analyzing && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm font-medium text-emerald-800">
              Analyzing meal photo &amp; matching dishes against food catalog...
            </div>
          )}

          {!analyzing && !result && (
            <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">
              <Sparkles className="mb-2 h-6 w-6 text-emerald-500" />
              Upload or snap a photo on the left to identify dishes and preview calories &amp; macros.
            </div>
          )}

          {!analyzing && result && (
            <div className="space-y-3">
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-sky-900">
                    {result.method === 'local_visual'
                      ? 'Built-in Visual Plate Scan'
                      : result.method === 'gemini_vision'
                        ? 'Gemini AI Vision Scan'
                        : 'OpenAI Vision Scan'}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {result.detected_tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-sky-800"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="mt-1 text-xs text-sky-800">{result.visual_summary}</p>
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {result.candidates.map((cand, idx) => {
                  const checked = selectedIndexes.includes(idx);
                  const qty = servingsMap[idx] ?? cand.servings;
                  const ratio = qty / Math.max(cand.servings || 1, 0.1);
                  return (
                    <div
                      key={`${cand.food_name}-${idx}`}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 transition ${
                        checked
                          ? 'border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <label className="flex min-w-48 flex-1 cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(idx)}
                          className="mt-1 h-4 w-4 rounded accent-emerald-600"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-slate-900">{cand.food_name}</span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {cand.confidence_score}% match
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {cand.match_reason} • {cand.category}
                          </div>
                          {cand.food_outcome && (
                            <div className="mt-0.5 text-[11px] text-emerald-700">{cand.food_outcome}</div>
                          )}
                        </div>
                      </label>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1 text-xs">
                          <input
                            type="number"
                            min="0.25"
                            step="0.25"
                            value={qty}
                            onChange={(e) =>
                              setServingsMap((prev) => ({
                                ...prev,
                                [idx]: Math.max(0.25, Number(e.target.value) || 0.25),
                              }))
                            }
                            className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-semibold"
                          />
                          <span className="text-slate-500">{cand.serving_unit}</span>
                        </div>
                        <div className="text-right text-xs tabular-nums">
                          <div className="font-bold text-slate-900">
                            {(cand.calories * ratio).toFixed(0)} kcal
                          </div>
                          <div className="text-[11px] text-slate-500">
                            P {(cand.protein_g * ratio).toFixed(1)}g • C {(cand.carbs_g * ratio).toFixed(1)}g • F{' '}
                            {(cand.fat_g * ratio).toFixed(1)}g
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="text-xs text-emerald-950">
                  <span className="font-semibold">{selectedCandidates.length} selected:</span>{' '}
                  <strong>+{totalSummary.calories} kcal</strong> • +{totalSummary.protein_g}g P • +
                  {totalSummary.carbs_g}g C • +{totalSummary.fat_g}g F • +{totalSummary.fiber_g}g Fiber
                </div>
                <button
                  type="button"
                  disabled={saving || selectedCandidates.length === 0}
                  onClick={handleLogSelected}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {saving ? 'Logging...' : `Log ${selectedCandidates.length} Item(s) with Photo`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
