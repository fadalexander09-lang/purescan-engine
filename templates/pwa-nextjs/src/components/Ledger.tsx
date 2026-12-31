import { useState } from 'react';
import { ShieldAlert, ShieldCheck, TriangleAlert, FlaskConical, ChevronDown } from 'lucide-react';
import { formatNutrientValue, UI_LABELS, type SupportedLocale } from '@purescan/i18n';
import type { NutritionResult, StrictnessTier, UnifiedScanResult } from '@purescan/core';
import { riskLabels } from '../../../shared/scan';

const tiers = ['standard', 'moderate', 'strict'] as const;

function Dial({ score }: { score: number }) {
  return (
    <div className="dial" dir="ltr">
      <svg viewBox="0 0 220 182" aria-hidden="true">
        {Array.from({ length: 51 }, (_, i) => (
          <path
            key={i}
            transform={'rotate(' + (-126 + i * 5.04) + ' 110 110)'}
            d={i % 5 === 0 ? 'M110 3v10' : 'M110 6v7'}
            stroke={i * 2 <= score ? 'currentColor' : '#bfcec7'}
            strokeWidth="1.6"
          />
        ))}
        <path
          className="track"
          d="M37.19 162.9 A90 90 0 1 1 182.81 162.9"
          pathLength="100"
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
        />
        {score > 0 && (
          <path
            d="M37.19 162.9 A90 90 0 1 1 182.81 162.9"
            pathLength="100"
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={score + ' 100'}
          />
        )}
      </svg>
      <div>
        <strong>{score}</strong>
        <span>/100</span>
      </div>
    </div>
  );
}

const rows = [
  ['fat', 'fat_g'],
  ['saturated_fat', 'saturated_fat_g'],
  ['trans_fat', 'trans_fat_g'],
  ['sodium', 'sodium_mg'],
  ['carbs', 'carbs_g'],
  ['fiber', 'fiber_g'],
  ['sugars', 'sugars_g'],
  ['added_sugars', 'added_sugars_g'],
  ['protein', 'protein_g'],
] as const;

function Nutrition({ data, locale }: { data: NutritionResult; locale: SupportedLocale }) {
  const [serving, setServing] = useState(false);
  const labels = UI_LABELS.nutrition;
  const grams = data.serving_size_g;
  const profile = serving && grams ? data.per_serving : data.per_100g;
  return (
    <>
      <div className="row">
        <h3>{labels.title[locale]}</h3>
        <div className="basis">
          <select
            aria-label={locale === 'en' ? 'Nutrition basis' : 'وحدة العرض'}
            value={serving ? 'serving' : '100g'}
            onChange={(e) => setServing(e.target.value === 'serving')}
          >
            <option value="100g">{labels.per_100g[locale]}</option>
            {grams && (
              <option value="serving">
                {labels.per_serving[locale]} ({formatNutrientValue(grams, 'g', locale)})
              </option>
            )}
          </select>
          <ChevronDown size={14} />
        </div>
      </div>
      <table aria-label={labels.title[locale]}>
        <tbody>
          <tr>
            <th scope="row">{labels.calories[locale]}</th>
            <td>{formatNutrientValue(profile.calories_kcal, 'kcal', locale)}</td>
          </tr>
          {rows.map(([name, key]) => (
            <tr key={key}>
              <th scope="row">{labels[name][locale]}</th>
              <td>{formatNutrientValue(profile[key], key === 'sodium_mg' ? 'mg' : 'g', locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

type Props = {
  result: UnifiedScanResult;
  locale: SupportedLocale;
  tier: StrictnessTier;
  changeTier: (tier: StrictnessTier) => void;
};

export default function Ledger({ result, locale, tier, changeTier }: Props) {
  const t = (en: string, ar: string) => (locale === 'en' ? en : ar);
  const { toxicity, verification, product, nutrition } = result;
  const { score, verdict, deductions, cap_applied: cap } = toxicity;
  const confidence = verification.confidence_score;
  const ingredients = product.ingredients_normalized ?? [];
  const unknown = ingredients.filter((item) => item.risk_level === 'unknown').length;
  const reformulated = verification.conflicts.some((c) => c.code === 'REFORMULATION_DETECTED');
  const wafer = verification.provenance.some((p) => p.source === 'demo_label_ocr');
  const oil = verification.provenance.some((p) => p.source === 'demo_usda_sr_legacy');
  const note = oil
    ? t(
        'The sample rules have no match for olive oil. Nutrition uses USDA values for generic olive oil.',
        'لم تطابق قواعد العينة زيت الزيتون. القيم الغذائية من بيانات وزارة الزراعة الأمريكية لزيت الزيتون العام.',
      )
    : unknown
      ? t(
          'Some ingredients are unverified. Check the label before relying on this score.',
          'بعض المكونات غير مؤكدة. تحقق من الملصق قبل الاعتماد على النتيجة.',
        )
      : result.summary.headline[locale];
  return (
    <>
      <div className="row head">
        <h2>
          <bdi>{product.name[locale]}</bdi>
        </h2>
        <div className="tiers" role="group" aria-label={t('Strictness', 'درجة التشدد')}>
          {tiers.map((value) => (
            <button key={value} aria-pressed={tier === value} onClick={() => changeTier(value)}>
              {UI_LABELS.strictness[value][locale]}
            </button>
          ))}
        </div>
      </div>
      <div className="summary" data-status={verdict}>
        <div className="instrument">
          <Dial score={score} />
          <strong>{t('Safety score', 'درجة السلامة')}</strong>
        </div>
        <div className="verdict">
          <div className="row">
            <span className="badge">
              {verdict === 'clean' ? <ShieldCheck /> : <ShieldAlert />}
              {verdict === 'clean' ? t('Clean', 'نظيف') : UI_LABELS.verdicts[verdict][locale]}
            </span>
            {cap != null && (
              <b>
                {t('Score capped at ', 'الحد الأقصى ')}
                <code>{cap}</code>
              </b>
            )}
            {toxicity.nova_group && <b dir="ltr">NOVA {toxicity.nova_group}</b>}
          </div>
          <div className="row confidence">
            <span>{t('Verification confidence', 'الثقة في التحقق')}</span>
            <code dir="ltr">{confidence}%</code>
          </div>
          <div className="meter" data-confidence={verification.confidence_tier} aria-hidden="true">
            <div style={{ transform: 'scaleX(' + confidence / 100 + ')' }} />
          </div>
          {verification.conflicts.map((c) => (
            <div key={c.code} className="warning">
              <TriangleAlert />
              <div>
                <strong>
                  {c.code === 'REFORMULATION_DETECTED'
                    ? t('Reformulation detected', 'تغيّرت التركيبة')
                    : t('Check the label', 'تحقق من الملصق')}
                </strong>
                <p>
                  {wafer && c.code === 'REFORMULATION_DETECTED'
                    ? t(
                        'Only the scanned label lists E171.',
                        'يظهر E171 على الملصق فقط دون سجل قاعدة البيانات.',
                      )
                    : c.message[locale]}
                </p>
              </div>
            </div>
          ))}
          {!reformulated && (
            <p>
              {toxicity.nova_group === 4 ? t('Ultra-processed food. ', 'غذاء فائق المعالجة. ') : ''}
              {note}
            </p>
          )}
        </div>
      </div>
      <div className="facts">
        <section>
          <h3>
            <FlaskConical />
            {t('Toxicity deductions', 'خصومات السمية')}
          </h3>
          {deductions.map((d) => (
            <article key={d.id}>
              <div className="row">
                <strong>
                  {d.label[locale].split(/(E[0-9]{3,4})/g).map((part, i) =>
                    i % 2 ? (
                      <code className="additive" key={i} dir="ltr">
                        {part}
                      </code>
                    ) : (
                      part
                    ),
                  )}
                </strong>
                <code dir="ltr">{d.points}</code>
              </div>
              <p>{d.reason[locale]}</p>
              <small>
                <bdi>{d.source}</bdi>
              </small>
            </article>
          ))}
          {!deductions.length && (
            <p>{t('No deductions under the selected rules.', 'لا خصومات حسب القواعد المحددة.')}</p>
          )}
          {cap != null && (
            <div className="cap row">
              <span>{t('Hard cap adjustment', 'تعديل الحد الأقصى')}</span>
              <code dir="ltr">{cap - 100 - deductions.reduce((total, d) => total + d.points, 0)}</code>
            </div>
          )}
          {ingredients.length > 0 && (
            <details key={result.scan_id}>
              <summary>
                {t('Ingredient review', 'مراجعة المكونات')} ({ingredients.length})
              </summary>
              {ingredients.map((item, i) => (
                <div className="row ingredient" key={i}>
                  <bdi>{item.name[locale]}</bdi>
                  <strong data-status={item.risk_level}>{riskLabels[item.risk_level][locale]}</strong>
                </div>
              ))}
            </details>
          )}
          {unknown > 0 && (
            <p className="unknown">
              {t('Unverified ingredients', 'مكونات غير مؤكدة')} ({unknown})
            </p>
          )}
        </section>
        <section>
          {nutrition ? (
            <Nutrition key={result.scan_id} data={nutrition} locale={locale} />
          ) : (
            <>
              <h3>{UI_LABELS.nutrition.title[locale]}</h3>
              <p>{t('Nutrition unavailable. Check the label.', 'القيم غير متاحة. تحقق من الملصق.')}</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
