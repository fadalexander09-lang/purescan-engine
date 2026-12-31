import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import type { DeductionItem, UnifiedScanResult } from '@purescan/core';
import {
  formatNutrientValue,
  pickText,
  UI_LABELS,
  type SupportedLocale,
} from '@purescan/i18n';

/**
 * Vercel React Native Best Practices applied:
 * - `list-performance-virtualize`: Uses FlashList instead of ScrollView.map for deductions.
 * - `list-performance-item-memo`: Memoized DeductionCard with zero inline style objects.
 * - `ui-pressable`: Uses Pressable instead of TouchableOpacity.
 * - `rendering-no-falsy-and` & `rendering-text-in-text-component`: Explicit ternaries & <Text> wrappers.
 */
const DeductionCard = memo(function DeductionCard({
  item,
  locale,
}: {
  item: DeductionItem;
  locale: SupportedLocale;
}) {
  return (
    <View style={styles.deductionCard}>
      <View style={styles.deductionTextCol}>
        <Text style={styles.deductionTitle}>{pickText(item.label, locale)}</Text>
        <Text style={styles.deductionReason}>{pickText(item.reason, locale)}</Text>
        <Text style={styles.deductionSource}>{item.source}</Text>
      </View>
      <View style={styles.pointsBadge}>
        <Text style={styles.pointsText}>{String(item.points)}</Text>
      </View>
    </View>
  );
});

interface ScanResultSheetProps {
  result: UnifiedScanResult;
  locale: SupportedLocale;
}

export function ScanResultSheet({ result, locale }: ScanResultSheetProps) {
  const [nutritionView, setNutritionView] = useState<'per_serving' | 'per_100g'>('per_serving');

  const renderDeduction = useCallback(
    ({ item }: { item: DeductionItem }) => <DeductionCard item={item} locale={locale} />,
    [locale]
  );

  const keyExtractor = useCallback((item: DeductionItem) => item.id, []);

  const nutrients = result.nutrition
    ? nutritionView === 'per_serving'
      ? result.nutrition.per_serving
      : result.nutrition.per_100g
    : null;

  return (
    <View style={styles.container}>
      {result.verification.conflict_detected ? (
        <View style={styles.conflictBanner}>
          <Text style={styles.conflictText}>
            {pickText(UI_LABELS.banners.conflictDetected, locale)}
          </Text>
        </View>
      ) : null}

      <View style={styles.scoreHeader}>
        <View style={styles.scoreMeta}>
          <Text style={styles.productTitle}>{pickText(result.product.name, locale)}</Text>
          <Text style={styles.verdictSubtitle}>
            {`${pickText(UI_LABELS.verdicts[result.toxicity.verdict], locale)} · ${result.verification.confidence_score}%`}
          </Text>
        </View>
        <Text style={styles.scoreValue}>{`${result.toxicity.score}/100`}</Text>
      </View>

      {nutrients ? (
        <View style={styles.nutritionBox}>
          <View style={styles.nutritionTopRow}>
            <Text style={styles.sectionTitle}>{pickText(UI_LABELS.nutrition.title, locale)}</Text>
            <View style={styles.toggleRow}>
              <Pressable
                onPress={() => setNutritionView('per_serving')}
                style={[styles.toggleBtn, nutritionView === 'per_serving' ? styles.toggleBtnActive : null]}
              >
                <Text style={styles.toggleBtnText}>
                  {pickText(UI_LABELS.nutrition.per_serving, locale)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setNutritionView('per_100g')}
                style={[styles.toggleBtn, nutritionView === 'per_100g' ? styles.toggleBtnActive : null]}
              >
                <Text style={styles.toggleBtnText}>
                  {pickText(UI_LABELS.nutrition.per_100g, locale)}
                </Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>{pickText(UI_LABELS.nutrition.calories, locale)}</Text>
            <Text style={styles.macroVal}>
              {formatNutrientValue(nutrients.calories_kcal, 'kcal', locale)}
            </Text>
          </View>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>{pickText(UI_LABELS.nutrition.protein, locale)}</Text>
            <Text style={styles.macroVal}>
              {formatNutrientValue(nutrients.protein_g, 'g', locale)}
            </Text>
          </View>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>{pickText(UI_LABELS.nutrition.carbs, locale)}</Text>
            <Text style={styles.macroVal}>
              {formatNutrientValue(nutrients.carbs_g, 'g', locale)}
            </Text>
          </View>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>{pickText(UI_LABELS.nutrition.fat, locale)}</Text>
            <Text style={styles.macroVal}>
              {formatNutrientValue(nutrients.fat_g, 'g', locale)}
            </Text>
          </View>
        </View>
      ) : null}

      {result.toxicity.deductions.length > 0 ? (
        <View style={styles.listWrapper}>
          <FlashList
            data={result.toxicity.deductions}
            renderItem={renderDeduction}
            keyExtractor={keyExtractor}
            estimatedItemSize={76}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: 12 },
  conflictBanner: {
    backgroundColor: '#451a03',
    borderColor: '#f59e0b',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  conflictText: { color: '#fde68a', fontSize: 13 },
  scoreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#18181b',
    borderRadius: 16,
    padding: 16,
  },
  scoreMeta: { flex: 1, marginEnd: 12 },
  productTitle: { color: '#f4f4f5', fontSize: 17, fontWeight: '700' },
  verdictSubtitle: { color: '#a1a1aa', fontSize: 13, marginTop: 4 },
  scoreValue: { color: '#34d399', fontSize: 24, fontWeight: '800' },
  nutritionBox: { backgroundColor: '#18181b', borderRadius: 16, padding: 16, gap: 8 },
  nutritionTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: '#f4f4f5', fontSize: 15, fontWeight: '600' },
  toggleRow: { flexDirection: 'row', gap: 6 },
  toggleBtn: { backgroundColor: '#27272a', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  toggleBtnActive: { backgroundColor: '#10b981' },
  toggleBtnText: { color: '#f4f4f5', fontSize: 12, fontWeight: '600' },
  macroRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  macroLabel: { color: '#a1a1aa', fontSize: 13 },
  macroVal: { color: '#f4f4f5', fontSize: 13, fontWeight: '600' },
  listWrapper: { flex: 1, minHeight: 160 },
  deductionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    backgroundColor: '#18181b',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  deductionTextCol: { flex: 1, marginEnd: 10 },
  deductionTitle: { color: '#f4f4f5', fontSize: 14, fontWeight: '600' },
  deductionReason: { color: '#a1a1aa', fontSize: 12, marginTop: 3 },
  deductionSource: { color: '#71717a', fontSize: 11, marginTop: 3 },
  pointsBadge: {
    backgroundColor: '#4c0519',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pointsText: { color: '#fda4af', fontSize: 12, fontWeight: '700' },
});
