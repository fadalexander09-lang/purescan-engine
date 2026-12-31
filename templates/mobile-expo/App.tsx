import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { StrictnessTier, UnifiedScanResult } from '@purescan/core';
import { pickText, UI_LABELS, type SupportedLocale } from '@purescan/i18n';
import { isScanResult } from '../shared/scan';
import { ScanResultSheet } from './src/components/ScanResultSheet';

const API_BASE_URL = process.env.EXPO_PUBLIC_PURESCAN_API_URL ?? 'http://localhost:3000';

export default function App() {
  // English-first default with one-tap Arabic toggle
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [tier, setTier] = useState<StrictnessTier>('moderate');
  const [result, setResult] = useState<UnifiedScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const statusMessage = loading
    ? (locale === 'en' ? 'Scanning barcode…' : 'جارٍ فحص الباركود…')
    : failed
      ? (locale === 'en' ? 'Scan unavailable. Check the API connection.' : 'تعذر الفحص. تحقق من الاتصال بالخادم.')
      : null;

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  const runDemoScan = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setFailed(false);
    setResult(null);
    const timeout = setTimeout(() => controller.abort(), 35000);
    try {
      const resp = await fetch(`${API_BASE_URL}/api/scan`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'barcode',
          barcode: '3017620422003',
          category: 'food',
          strictnessTier: tier,
        }),
      });
      if (!resp.ok || !resp.headers.get('content-type')?.includes('application/json')) {
        throw new Error('Scan unavailable');
      }
      const data: unknown = await resp.json();
      if (!isScanResult(data) || controller.signal.aborted) throw new Error('Invalid scan result');
      if (request.current === controller) setResult(data);
    } catch {
      if (request.current === controller) setFailed(true);
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [tier]);

  return (
    <SafeAreaView style={[styles.safeArea, locale === 'ar' ? styles.rtl : styles.ltr]}>
      <View style={styles.header}>
        <Text style={styles.brand}>PureScan Mobile</Text>
        <Pressable
          onPress={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
          style={styles.langBtn}
        >
          <Text style={styles.langText}>{locale === 'en' ? 'العربية' : 'English'}</Text>
        </Pressable>
      </View>

      <View style={styles.tierRow}>
        {(['standard', 'moderate', 'strict'] as const).map((t) => (
          <Pressable
            key={t}
            disabled={loading}
            onPress={() => { setTier(t); setResult(null); }}
            style={[styles.tierBtn, tier === t ? styles.tierBtnActive : null]}
          >
            <Text style={styles.tierText}>{pickText(UI_LABELS.strictness[t], locale)}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable disabled={loading} onPress={runDemoScan} style={[styles.scanBtn, loading && styles.busy]}>
        <Text style={styles.scanBtnText}>
          {locale === 'en' ? 'Scan Demo Barcode' : 'فحص باركود تجريبي'}
        </Text>
      </Pressable>

      {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}

      {result ? <ScanResultSheet result={result} locale={locale} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  ltr: { direction: 'ltr' },
  rtl: { direction: 'rtl' },
  busy: { opacity: 0.55 },
  safeArea: { flex: 1, backgroundColor: '#09090b', padding: 16, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: '#f4f4f5', fontSize: 22, fontWeight: '800' },
  langBtn: {
    borderColor: '#3f3f46',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  langText: { color: '#e4e4e7', fontSize: 13, fontWeight: '600' },
  tierRow: { flexDirection: 'row', gap: 8 },
  tierBtn: { backgroundColor: '#27272a', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  tierBtnActive: { backgroundColor: '#10b981' },
  tierText: { color: '#f4f4f5', fontSize: 13, fontWeight: '600' },
  scanBtn: {
    backgroundColor: '#10b981',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  scanBtnText: { color: '#09090b', fontSize: 15, fontWeight: '700' },
  statusText: { color: '#a1a1aa', fontSize: 13, textAlign: 'center' },
});
