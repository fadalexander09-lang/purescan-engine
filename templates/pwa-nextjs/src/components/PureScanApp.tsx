'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { Barcode, Camera, Check, CodeXml, Globe, ScanLine } from 'lucide-react';
import type { StrictnessTier, UnifiedScanResult } from '@purescan/core';
import { getDirection, type SupportedLocale } from '@purescan/i18n';
import { isScanResult } from '../../../shared/scan';
import type { DemoRequest } from '../lib/samples';
import { staticDemo, basePath } from '../lib/base';
import Ledger from './Ledger';

const CameraScannerLazy = dynamic(() => import('./CameraScannerLazy'), { ssr: false });
type Selection =
  | Pick<DemoRequest, 'mode' | 'sample'>
  | { mode: 'text-search'; ingredientsText: string }
  | { mode: 'barcode'; barcode: string };
const first: Selection = { mode: 'demo', sample: 'wafer' };
const samples = {
  wafer: { en: 'Catch silent E171 reformulation', ar: 'اكتشف إضافة E171 غير المعلنة' },
  spread: { en: 'Audit ultra-processed snack', ar: 'افحص وجبة خفيفة فائقة المعالجة' },
  oil: { en: 'Inspect clean extra-virgin olive oil', ar: 'افحص زيت زيتون بكر ممتاز' },
};

export default function PureScanApp() {
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const t = (en: string, ar: string) => (locale === 'en' ? en : ar);
  const [tier, setTier] = useState<StrictnessTier>('moderate');
  const [selection, setSelection] = useState<Selection>(first);
  const [result, setResult] = useState<UnifiedScanResult | null>(null);
  const [label, setLabel] = useState('');
  const [barcode, setBarcode] = useState('');
  const [camera, setCamera] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<number | null>(null);
  const active = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.dir = getDirection(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const run = useCallback(async (next: Selection, strictnessTier: StrictnessTier) => {
    const id = ++sequence.current;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setSelection(next);
    setTier(strictnessTier);
    setError(null);
    setCamera(false);
    setPending(true);
    try {
      const body = JSON.stringify({ ...next, strictnessTier });
      let data: unknown;
      if (process.env.NEXT_PUBLIC_STATIC_DEMO === 'true') {
        const { localScan } = await import('../lib/static');
        data = await localScan(body);
      } else {
        const response = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body,
        });
        if (!response.ok) throw response.status;
        data = await response.json();
      }
      if (!isScanResult(data)) throw new Error('Unexpected result');
      if (sequence.current === id) setResult(data);
    } catch (reason) {
      if (sequence.current === id) {
        setError(typeof reason === 'number' ? reason : 500);
        setResult(null);
        if (next.mode === 'barcode') field.current?.focus();
      }
    } finally {
      if (sequence.current === id) setPending(false);
    }
  }, []);
  useEffect(() => {
    void run(first, 'moderate');
    return () => {
      sequence.current++;
      active.current?.abort();
    };
  }, [run]);

  const scan = (code: string) => {
    setBarcode(code);
    void run({ mode: 'barcode', barcode: code.trim() }, tier);
  };
  const demo = selection.mode === 'demo';
  return (
    <>
      <a className="skip" href="#workbench">
        {t('Skip to workbench', 'انتقل إلى منصة الفحص')}
      </a>
      <header>
        <div className="wrap row">
          <div className="brand" dir="ltr">
            <Image src={basePath + '/icon.svg'} unoptimized width={34} height={34} alt="" />
            PureScan
          </div>
          <nav>
            <a href="https://github.com/fadalexander09-lang/purescan-engine">
              <CodeXml />
              GitHub
            </a>
            <button
              onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
              aria-label={t('Switch to Arabic', 'Switch to English')}
            >
              <Globe />
              <span lang={t('ar', 'en')}>{t('العربية', 'English')}</span>
            </button>
          </nav>
        </div>
      </header>
      <main id="workbench" className="wrap">
        <div className="title">
          <h1>{t('Audit workbench', 'منصة الفحص')}</h1>
          <span className="live">{t('Live demo', 'تجربة مباشرة')}</span>
        </div>
        <div className="workspace">
          <section className="controls" aria-label={t('Choose a product', 'اختر منتجًا')}>
            <h2>{t('Try a sample', 'جرّب عينة')}</h2>
            <div className="samples">
              {(Object.keys(samples) as DemoRequest['sample'][]).map((sample) => (
                <button
                  key={sample}
                  aria-pressed={selection.mode === 'demo' && selection.sample === sample}
                  onClick={() => run({ mode: 'demo', sample }, tier)}
                >
                  <Image src={basePath + '/' + sample + '.svg'} alt="" width={65} height={58} />
                  <span>{samples[sample][locale]}</span>
                  <i>
                    <Check size={13} strokeWidth={3} />
                  </i>
                </button>
              ))}
            </div>
            {staticDemo ? (
              <form
                className="manual"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run({ mode: 'text-search', ingredientsText: label }, tier);
                }}
              >
                <label htmlFor="ingredients">{t('Audit a food label', 'افحص ملصقًا غذائيًا')}</label>
                <textarea
                  id="ingredients"
                  dir="auto"
                  name="ingredients"
                  required
                  maxLength={16000}
                  rows={2}
                  placeholder={t('Sugar, flour, E171…', 'سكر، دقيق، E171…')}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <button className="submit" disabled={pending && !demo}>
                  <ScanLine />
                  {t('Run audit', 'ابدأ الفحص')}
                </button>
                <p>
                  {t(
                    'Live barcode lookups require the Node or Vercel API route.',
                    'يتطلب البحث المباشر بالباركود واجهة برمجة التطبيقات على Node أو Vercel.',
                  )}
                </p>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  scan(barcode);
                }}
              >
                <label htmlFor="barcode">{t('Scan your own product', 'افحص منتجك')}</label>
                <div className="field">
                  <Barcode />
                  <input
                    id="barcode"
                    name="barcode"
                    ref={field}
                    aria-label={t('Product barcode', 'باركود المنتج')}
                    placeholder={t('Enter barcode…', 'أدخل الباركود…')}
                    autoComplete="off"
                    spellCheck={false}
                    inputMode="numeric"
                    required
                    maxLength={14}
                    pattern="[0-9]{8}|[0-9]{12,14}"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                  />
                </div>
                <button className="submit" disabled={pending && !demo}>
                  <ScanLine />
                  {pending && !demo ? t('Auditing…', 'جارٍ الفحص…') : t('Run audit', 'ابدأ الفحص')}
                </button>
                <button
                  type="button"
                  aria-label={
                    camera
                      ? t('Close scanner', 'أغلق الماسح')
                      : t('Open camera scanner', 'افتح ماسح الكاميرا')
                  }
                  className="camera"
                  aria-expanded={camera}
                  onClick={() => setCamera(!camera)}
                >
                  <Camera />
                  {camera
                    ? t('Close scanner', 'أغلق الماسح')
                    : t('Open camera scanner', 'افتح ماسح الكاميرا')}
                </button>
              </form>
            )}
            {camera && <CameraScannerLazy locale={locale} onDetected={scan} />}
          </section>
          <section
            className="ledger"
            aria-live="polite"
            aria-busy={pending}
            aria-label={t('Audit verdict', 'نتيجة الفحص')}
          >
            {error ? (
              <div className="message">
                {error === 422
                  ? staticDemo
                    ? t(
                        'Enter a comma-separated food ingredient list.',
                        'أدخل قائمة المكونات مفصولة بفواصل.',
                      )
                    : t('Check the barcode digits and try again.', 'تحقق من أرقام الباركود وأعد المحاولة.')
                  : error === 404
                    ? t('Product unavailable. Try another barcode.', 'المنتج غير متاح. جرّب باركود آخر.')
                    : t('Audit unavailable. Try again.', 'الفحص غير متاح. أعد المحاولة.')}
              </div>
            ) : result ? (
              <Ledger
                result={result}
                locale={locale}
                tier={tier}
                changeTier={(next) => run(selection, next)}
              />
            ) : (
              <div className="message">{t('Running audit…', 'جارٍ الفحص…')}</div>
            )}
          </section>
        </div>
        <footer>
          {t(
            'Samples use reference data. Only matched ingredients affect the safety score.',
            'تستخدم العينات بيانات مرجعية. تؤثر المكونات المطابقة فقط في تقييم السلامة.',
          )}
        </footer>
      </main>
    </>
  );
}
