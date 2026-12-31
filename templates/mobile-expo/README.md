# PureScan Mobile Starter (`templates/mobile-expo`)

English-first Expo / React Native starter for **Android & iOS** with one-tap Arabic (RTL) support, built following React Native performance best practices:

- **Virtualized Lists:** Uses `@shopify/flash-list` with memoized `DeductionCard` items and hoisted `StyleSheet.create` styles.
- **Native Dependency Isolation:** All native modules (`expo-camera`, `expo-image`, `react-native-safe-area-context`) live exclusively inside `templates/mobile-expo/package.json`.
- **RTL Ready:** Uses logical layout properties (`marginEnd`) and `@purescan/i18n` bilingual labels.

## Run Locally
```bash
cd templates/mobile-expo
npm install
EXPO_PUBLIC_PURESCAN_API_URL=http://localhost:3000 npm start
```
