# Skolar — EAS Build & OTA Update Guide

## 1. Push an Over-the-Air (OTA) Update (Most Changes)
For JavaScript, UI, SQLite, or bundled-asset changes, an OTA update usually avoids rebuilding the APK. **Target the branch and environment that match the app installed on the phone**: use `testing` for testing builds, and use `production` for Production installs. A Production install will not receive updates sent to `testing`.

OTA updates require a binary with `expo-updates` enabled and a matching runtime fingerprint. Changes to native configuration or native dependencies require a new build before the installed app can receive OTA updates.

For testing builds:

```powershell
npx eas-cli update --branch testing --environment preview --message "Describe your change"
```

**On your phone:**
1. Open Skolar once (with internet) to download the update in the background.
2. Force-close Skolar completely and reopen it to apply the update.

---

## 2. Build a New Android APK (Native / Config Changes Only)
You only need a new APK if you:
- Install or upgrade a native dependency (`package.json`)
- Change `app.json` native config (`plugins`, `permissions`, `scheme`, `icon`, `android.package`)
- Change `metro.config.js` (or anything else that changes `runtimeVersion` fingerprint)

Run:
```powershell
npx eas-cli build --platform android --profile testing
```
Scan the QR code (or open the link) on your Android phone, download the `.apk`, and tap **Install / Update**.

---

## 3. Production (Play Store) — When Ready
- Build Play Store `.aab`:
  ```powershell
  npx eas-cli build --platform android --profile production
  ```
- For a direct-install Production APK, use the `production-internal` profile:
  ```powershell
  npx eas-cli build --platform android --profile production-internal
  ```
- Push OTA updates to Play Store users:
  ```powershell
  $env:SKOOLA_ENV = "production"
  $env:EXPO_PUBLIC_APP_ENV = "production"
  npx eas-cli update --branch production --environment production --message "Describe release"
  ```

## 4. Install a Production APK directly on a phone
For a direct install instead of a Play Store release, build the internal APK
with the Production Supabase environment and Production update channel:

```powershell
npx eas-cli build --platform android --profile production-internal
```

Install the resulting APK on the phone. Later Production OTA updates should
target the `production` branch and must match the installed app's runtime
version:

```powershell
$env:SKOOLA_ENV = "production"
$env:EXPO_PUBLIC_APP_ENV = "production"
npx eas-cli update --branch production --environment production --message "Describe release"
```
