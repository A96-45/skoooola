# Android development builds and OTA updates

The app is linked to the Expo project `@lwsjnfwkajbefiawkeiwa/skoooola`. EAS Update is configured for Android with the `fingerprint` runtime policy. This keeps updates limited to builds with a compatible native fingerprint. EAS remote version management increments Android build numbers on each build.

## Build profiles

| Profile | Purpose | Artifact | Update channel | Supabase project |
| --- | --- | --- | --- | --- |
| `development` | Native development client with developer tools | Internal APK | `development` | Development |
| `testing` | Production-like internal testing without developer tools | Internal APK | `testing` | Development |
| `production` | Future store release; not submitted by these commands | Android App Bundle | `production` | Production |

Development and testing updates are kept separate from production. No Play Store submission or production update has been performed.
The EAS profiles explicitly set `SKOOLA_ENV` so development/testing builds use the Development Supabase project and only the production profile uses Production. Local Expo configuration defaults to Development; do not override it with Production credentials during development.

## Build and install the development APK

EAS Build runs remotely and uploads the project archive to Expo. From an authorized workstation, use:

```powershell
npx eas-cli@latest build --platform android --profile development
```

Download the APK from the build page, then install it with Android platform tools:

```powershell
adb devices
adb install -r .\skoooola-development.apk
npm start
```

The development build uses the Expo development launcher; keep `npm start` running to connect to Metro. The `testing` APK is a release-like internal build and can be created with:

```powershell
npx eas-cli@latest build --platform android --profile testing
```

Install the downloaded testing APK the same way. Keep the EAS-managed Android signing credentials stable when replacing an installed build; uninstalling the app can erase its local SQLite data.

For a local Android build and install from the project root, run:

```powershell
npx expo run:android
```

To build the debug APK without launching it:

```powershell
.\android\gradlew.bat -p android :app:assembleDebug
```

The APK is written to `android\app\build\outputs\apk\debug\app-debug.apk`. The launcher name is **Skolar**; the Expo slug, Android package ID, and OAuth URL scheme remain unchanged to preserve project and sign-in configuration.

## Publishing a compatible OTA update

Only JavaScript and asset changes that are compatible with the installed native runtime should be sent over the air. For the Android testing build, run this from PowerShell:

```powershell
$env:CI = "1"
npx eas-cli@latest update --platform android --channel development --environment development --message "Describe the change"
npx eas-cli@latest update --platform android --channel testing --environment preview --message "Describe the change"
```

Always specify `--platform android` for an Android-only release. Omitting it makes EAS export all platforms, including web; the failed attempt reached the web `expo-sqlite` WASM resolver even though the Android bundle succeeds. Explicit `--environment preview` also prevents accidentally publishing with the development environment variables. Use `--channel testing` to target the channel configured for the testing build.

For a development client, load an available update from its developer menu's **Extensions** tab. For the testing APK, force-close and reopen the app twice so it can download the update and start it on the next launch.

## When an APK is required

An OTA update is appropriate for JavaScript, styling, and bundled asset changes that preserve the installed app's native fingerprint and runtime version.

Build and install a new APK when changing native code or dependencies, Expo config plugins, Android permissions or manifest entries, the app scheme/package, the Expo SDK/native runtime, or anything else that changes the fingerprint. The `fingerprint` policy prevents an update for a changed native runtime from being delivered to an incompatible installed build. Keep each release channel's APK and published updates aligned.

EAS Update does not synchronize SQLite data or make academic records available across devices. That remains future backend work.

## OAuth diagnostics

Development builds write stage-level diagnostics prefixed with `[SkolaAuth]`. They record OAuth startup, callback receipt (without callback values), code exchange, persisted-session verification, role RPC, role activation, modal loading cleanup, and observed navigation. Emails, authorization codes, tokens, lecturer access codes, and full callback URLs are not logged.

To collect the diagnostic lines from a connected Android device in PowerShell:

```powershell
adb logcat | Select-String "\[SkolaAuth\]"
```

The browser callback can take up to two minutes; network stages time out after 30 seconds and local persistence stages after 15 seconds. The modal clears its loading indicator on success, failure, cancellation, or timeout. A phone reproduction is still required to identify the specific runtime failure stage.
