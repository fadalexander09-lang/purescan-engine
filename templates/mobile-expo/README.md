# PureScan Mobile Starter (`templates/mobile-expo`)

English-first Expo / React Native starter for **Android & iOS** with one-tap Arabic (RTL) support, built following React Native performance best practices:

- **Virtualized Lists:** Uses `@shopify/flash-list` with memoized `DeductionCard` items and hoisted `StyleSheet.create` styles.
- **Native Dependency Isolation:** All native modules (`expo-camera`, `expo-image`, `react-native-safe-area-context`) live exclusively inside `templates/mobile-expo/package.json`.
- **RTL Ready:** Uses logical layout properties (`marginEnd`) and `@purescan/i18n` bilingual labels.

## Run Locally
```bash
npm ci && npm run build
cd templates/mobile-expo
npm install
EXPO_PUBLIC_PURESCAN_API_URL=http://localhost:3000 npm start
```

Use a device-reachable HTTPS API origin for physical devices. The public Expo variable
is bundled into the app and must contain no secrets. The default localhost address works
only where the backend is reachable on that loopback interface.

Run `npm run typecheck` and `npx expo install --check` inside the template.
Use `npx expo export --platform android --platform ios` to produce both production
JavaScript bundles. Signing and native app builds are separate steps.
