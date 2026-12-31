/**
 * PureScan Engine — Modular Developer Configuration Example
 * Copy this file to `purescan.config.ts` and enable only the modules your app needs.
 */

export type StrictnessTier = 'standard' | 'moderate' | 'strict';
export type InputMode = 'barcode' | 'label-vision' | 'meal-vision' | 'text-search';
export type SupportedLocale = 'en' | 'ar';
export type TargetPlatform = 'pwa-nextjs' | 'mobile-expo' | 'headless-api';

export interface PureScanConfig {
  appName: string;
  contactEmail: string; // Required by Open Food Facts / Open Beauty Facts User-Agent policy
  platform: TargetPlatform;
  defaultLocale: SupportedLocale;
  supportedLocales: SupportedLocale[];
  defaultStrictness: StrictnessTier;
  enabledInputs: InputMode[];
  categories: {
    food: boolean;
    cosmetics: boolean;
    packaging: boolean;
    textiles: boolean;
  };
  verification: {
    enableOcrCrossCheck: boolean;
    enableMacroCalorieAudit: boolean;
    preferLiveLabelOnConflict: boolean;
    minimumHighConfidenceScore: number; // 0-100, default 80
  };
  connectors: {
    openFoodFacts: { enabled: boolean; countrySubdomain?: string };
    openBeautyFacts: { enabled: boolean };
    usdaFoodDataCentral: { enabled: boolean; apiKeyEnv: string };
    epaCompToxCtx: { enabled: boolean; apiKeyEnv: string };
    pubChem: { enabled: boolean; maxRequestsPerSecond: number };
    efsaOpenFoodToxLocal: { enabled: boolean; rulepackPath: string };
  };
}

export const pureScanConfig: PureScanConfig = {
  appName: 'MyPureScanApp',
  contactEmail: 'dev@example.com',
  platform: 'pwa-nextjs',
  defaultLocale: 'en',
  supportedLocales: ['en', 'ar'],
  defaultStrictness: 'moderate',
  enabledInputs: ['barcode', 'label-vision', 'meal-vision', 'text-search'],
  categories: {
    food: true,
    cosmetics: true,
    packaging: true,
    textiles: true,
  },
  verification: {
    enableOcrCrossCheck: true,
    enableMacroCalorieAudit: true,
    preferLiveLabelOnConflict: true,
    minimumHighConfidenceScore: 80,
  },
  connectors: {
    openFoodFacts: { enabled: true, countrySubdomain: 'world' },
    openBeautyFacts: { enabled: true },
    usdaFoodDataCentral: { enabled: true, apiKeyEnv: 'USDA_FDC_API_KEY' },
    epaCompToxCtx: { enabled: true, apiKeyEnv: 'EPA_CTX_API_KEY' },
    pubChem: { enabled: true, maxRequestsPerSecond: 4 },
    efsaOpenFoodToxLocal: {
      enabled: true,
      rulepackPath: './data/rulepacks/efsa-oft3-index.json',
    },
  },
};
