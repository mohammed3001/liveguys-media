# Mobile App Setup

## 1. Firebase Configuration (REQUIRED before first build)

Without these files the app will not compile.

### Android
1. Open [Firebase Console](https://console.firebase.google.com) → your project → Project settings
2. Under "Your apps" select the Android app (or add one with package `com.liveguys.app`)
3. Download `google-services.json`
4. Place it at: `android/app/google-services.json`

### iOS
1. In the same Firebase project, select the iOS app (or add one with bundle ID `com.liveguys.app`)
2. Download `GoogleService-Info.plist`
3. Place it at: `ios/Runner/GoogleService-Info.plist`
4. Open `ios/Runner.xcworkspace` in Xcode and drag the plist into the Runner target (check "Copy items if needed")

Both files are gitignored — never commit them.

---

## 2. Environment Variables (dart-define)

Copy the example file and fill in real values:

```bash
cp dart-define.example.json dart-define.json
# Edit dart-define.json with your actual keys
```

`dart-define.json` is gitignored — never commit it.

---

## 3. Build Commands

### Debug (development)
```bash
flutter run --dart-define-from-file=dart-define.json
```

### Release APK (Android)
```bash
flutter build apk --release --dart-define-from-file=dart-define.json
```

### Release App Bundle (Play Store)
```bash
flutter build appbundle --release --dart-define-from-file=dart-define.json
```

### Release IPA (iOS)
```bash
flutter build ipa --release --dart-define-from-file=dart-define.json
```

---

## 4. iOS Certificate Pinning

TrustKit pinning for iOS is deferred. Current status:
- Android: pinning active via `android/app/src/main/res/xml/network_security_config.xml`
- iOS: **not yet implemented** — add TrustKit before public App Store release

To add TrustKit:
1. `pod 'TrustKit'` in `ios/Podfile`
2. Configure in `AppDelegate.swift` with the same SHA-256 pins used in the Android config

---

## 5. Signing

### Android
Place your keystore at `android/app/liveguys.jks` and add to `android/key.properties`:
```
storePassword=...
keyPassword=...
keyAlias=liveguys
storeFile=liveguys.jks
```

### iOS
Configure signing in Xcode → Runner → Signing & Capabilities with your Apple Developer team and provisioning profile.
