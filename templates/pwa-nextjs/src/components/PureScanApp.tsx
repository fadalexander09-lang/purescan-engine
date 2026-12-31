'use client';

import { memo, useState, useRef, useEffect } from 'react';
import { isScanResult, riskLabels } from '../../../shared/scan';
import dynamic from 'next/dynamic';
import type { DeductionItem, StrictnessTier, UnifiedScanResult } from '@purescan/core';
import {
  conflictBanner,
  formatNutrientValue,
  getDirection,
  pickText,
  UI_LABELS,
  type SupportedLocale,
} from '@purescan/i18n';

// Vercel Best Practice (`bundle-dynamic-imports`): keep camera scanner out of initial bundle
const CameraScannerLazy = dynamic(() => import('./CameraScannerLazy'), {
  ssr: false,
});

const DeductionRow = memo(function DeductionRow({
  item,
  locale,
}: {
  item: DeductionItem;
  locale: SupportedLocale;
}) {
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
      <div className="min-w-0">
        <p className="font-medium text-zinc-100">{pickText(item.label, locale)}</p>
        <p className="mt-1 text-xs text-zinc-400">{pickText(item.reason, locale)}</p>
        <p className="mt-1 text-[11px] text-zinc-500">{item.source}</p>
      </div>
      <span className="shrink-0 rounded-lg bg-rose-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-rose-300">
        {item.points}
      </span>
    </li>
  );
});

const riskColors = {
  safe: 'text-emerald-400', low: 'text-lime-300', moderate: 'text-amber-300',
  high: 'text-orange-400', critical: 'text-rose-400', unknown: 'text-zinc-300',
};

export default function PureScanApp() {
  // English-first default with one-tap Arabic RTL toggle
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [tier, setTier] = useState<StrictnessTier>('moderate');
  const [barcode, setBarcode] = useState('3017620422003');
  const [nutritionView, setNutritionView] = useState<'per_100g' | 'per_serving'>('per_serving');
  const [showCamera, setShowCamera] = useState(false);
  const [result, setResult] = useState<UnifiedScanResult | null>(null);
  const [error, setError] = useState<number | null>(null);
  const [isPending, setPending] = useState(false);
  const sequence = useRef(0);
  const active = useRef<AbortController | null>(null);
  const dir = getDirection(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  useEffect(() => () => active.current?.abort(), []);

  const resetScan = () => {
    sequence.current++;
    active.current?.abort();
    setPending(false);
    setError(null);
    setResult(null);
  };

  const runBarcodeScan = async (code: string) => {
    resetScan();
    const id = sequence.current;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ mode: 'barcode', barcode: code, category: 'food', strictnessTier: tier }),
      });
      if (!response.ok) throw response.status;
      const data: unknown = await response.json();
      if (!isScanResult(data)) throw new Error('Unexpected result');
      if (sequence.current === id && !controller.signal.aborted) {
        setNutritionView(data.nutrition?.serving_size_g ? 'per_serving' : 'per_100g');
        setResult(data);
      }
    } catch (reason) {
      if (sequence.current === id && !controller.signal.aborted) {
        setError(typeof reason === 'number' ? reason : 500);
      }
    } finally {
      if (sequence.current === id && !controller.signal.aborted) {
        active.current = null;
        setPending(false);
      }
    }
  };

  const activeNutrients =
    result?.nutrition
      ? nutritionView === 'per_serving'
        ? result.nutrition.per_serving
        : result.nutrition.per_100g
      : null;

  return (
    <main dir={dir} lang={locale} className="mx-auto max-w-2xl px-4 py-8 text-zinc-100">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">PureScan Engine</h1>
          <p className="text-sm text-zinc-400">
            {locale === 'en'
              ? 'Verified 0-100 Toxicity Audit + Nutrition Facts'
              : 'فحص السمّية (0–100) + القيمة الغذائية الموثّقة'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
          className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-800"
        >
          {locale === 'en' ? 'العربية' : 'English'}
        </button>
      </header>

      <section className="mt-6 space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {(['standard', 'moderate', 'strict'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { resetScan(); setTier(t); }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tier === t
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {pickText(UI_LABELS.strictness[t], locale)}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={barcode}
            dir="ltr"
            inputMode="numeric"
            maxLength={64}
            onChange={(e) => { resetScan(); setBarcode(e.target.value); }}
            placeholder={locale === 'en' ? 'Enter EAN/UPC barcode...' : 'أدخل رقم الباركود...'}
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() => runBarcodeScan(barcode)}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {isPending
              ? locale === 'en'
                ? 'Scanning...'
                : 'جارٍ الفحص...'
              : locale === 'en'
                ? 'Scan'
                : 'فحص'}
          </button>
          <button
            type="button"
            onClick={() => setShowCamera((prev) => !prev)}
            className="rounded-xl border border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-800"
          >
            {locale === 'en' ? 'Camera' : 'كاميرا'}
          </button>
        </div>

        {showCamera ? (
          <CameraScannerLazy
            locale={locale}
            onDetected={(code) => {
              setBarcode(code);
              setShowCamera(false);
              runBarcodeScan(code);
            }}
            onClose={() => setShowCamera(false)}
          />
        ) : null}

        {error ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
            {error === 422
              ? (locale === 'en' ? 'Check the barcode digits.' : 'تحقق من أرقام الباركود.')
              : error === 404
                ? (locale === 'en' ? 'Product unavailable.' : 'المنتج غير متوفر.')
                : (locale === 'en' ? 'Scan failed. Try again later.' : 'تعذر الفحص. حاول لاحقاً.')}
          </div>
        ) : null}
      </section>

      {result ? (
        <section className="mt-6 space-y-5">
          {result.verification.conflict_detected ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
              {conflictBanner(result.verification, locale)}
            </div>
          ) : null}

          <div className="flex items-center justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
            <div>
              <h2 className="text-lg font-semibold">{pickText(result.product.name, locale)}</h2>
              <p className="mt-1 text-sm text-zinc-400">
                {pickText(UI_LABELS.verdicts[result.toxicity.verdict], locale)} ·{' '}
                {pickText(UI_LABELS.confidence[result.verification.confidence_tier], locale)} (
                {result.verification.confidence_score}%)
              </p>
            </div>
            <div className="text-end">
              <span className="text-3xl font-bold tabular-nums text-emerald-400">
                {result.toxicity.score}
              </span>
              <span className="text-sm text-zinc-500"> / 100</span>
            </div>
          </div>

          <p className="text-sm text-zinc-300">{pickText(result.summary.headline, locale)}</p>
          {result.product.ingredients_normalized?.length ? (
            <ul className="flex flex-wrap gap-2 text-sm">
              {result.product.ingredients_normalized.map((item, i) => (
                <li key={item.canonical_id + i} className="rounded-lg bg-zinc-900 px-3 py-2">
                  <bdi>{pickText(item.name, locale)}</bdi>{' '}
                  <span className={riskColors[item.risk_level]}>{pickText(riskLabels[item.risk_level], locale)}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {result.toxicity.deductions.length > 0 ? (
            <ul className="space-y-2">
              {result.toxicity.deductions.map((d) => (
                <DeductionRow key={d.id} item={d} locale={locale} />
              ))}
            </ul>
          ) : null}

          {activeNutrients ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">{pickText(UI_LABELS.nutrition.title, locale)}</h3>
                <div className="flex gap-1">
                  {(['per_serving', 'per_100g'] as const).map((view) => (
                    <button
                      key={view}
                      type="button"
                      onClick={() => setNutritionView(view)}
                      className={`rounded-lg px-2.5 py-1 text-xs ${
                        nutritionView === view
                          ? 'bg-zinc-100 text-zinc-950'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {pickText(UI_LABELS.nutrition[view], locale)}
                    </button>
                  ))}
                </div>
              </div>
              <dl className="mt-4 divide-y divide-zinc-800 text-sm">
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-400">{pickText(UI_LABELS.nutrition.calories, locale)}</dt>
                  <dd className="font-mono tabular-nums">
                    {formatNutrientValue(activeNutrients.calories_kcal, 'kcal', locale)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-400">{pickText(UI_LABELS.nutrition.protein, locale)}</dt>
                  <dd className="font-mono tabular-nums">
                    {formatNutrientValue(activeNutrients.protein_g, 'g', locale)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-400">{pickText(UI_LABELS.nutrition.carbs, locale)}</dt>
                  <dd className="font-mono tabular-nums">
                    {formatNutrientValue(activeNutrients.carbs_g, 'g', locale)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-400">{pickText(UI_LABELS.nutrition.fat, locale)}</dt>
                  <dd className="font-mono tabular-nums">
                    {formatNutrientValue(activeNutrients.fat_g, 'g', locale)}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-zinc-400">{pickText(UI_LABELS.nutrition.sodium, locale)}</dt>
                  <dd className="font-mono tabular-nums">
                    {formatNutrientValue(activeNutrients.sodium_mg, 'mg', locale)}
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
