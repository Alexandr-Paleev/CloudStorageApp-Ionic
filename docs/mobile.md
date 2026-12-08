# Mobile app

The iOS project is in `ios/` and the app runs: built with Capacitor 8 against
Xcode 26.6, launched on an iPhone 17 simulator under iOS 26.5.

Four Capacitor plugins do the work that makes it a shell rather than a frame
around a website: the system share sheet for links, a keyboard that resizes the
body instead of the whole WebView, haptic feedback on the one irreversible tap,
and a status bar that follows the theme. The status bar is left **overlaying**
the page — `setOverlaysWebView(false)` is the Android reflex, and on iOS it
insets the WebView and fills the gap with the window background, which is a
black band with no clock in it. Ionic's `--ion-safe-area-top` already keeps
every header clear of it.

<p align="center">
  <img src="screenshots/ios-login.png" alt="The app running on an iPhone 17 simulator: the sign-in card, Sign in with Google, and Just looking? Open a demo account" width="320">
</p>

```bash
npm run build
npx cap sync ios
npx cap open ios     # then Run, or:
npx cap run ios --target "<simulator id from npx cap run ios --list>"
```

**Requirements**: a Mac with Xcode. CocoaPods is *not* needed — Capacitor 8
distributes plugins through Swift Package Manager. Publishing to the App Store
additionally needs an Apple Developer account ($99/year).

### What the shell needed that the browser did not

A Capacitor WebView serves the page from `capacitor://localhost`, and that one
fact broke three things. All three are fixed;
[ADR 0010](decisions/0010-the-native-shell-has-its-own-origin.md) has the
reasoning.

- **Eleven `fetch` calls named their route with a path.** Correct in a browser,
  where the page and the functions share a deployment; a 404 in the shell.
  `apiUrl()` prefixes `VITE_API_ORIGIN` when — and only when — the app is
  running natively, so the web build still calls its own deployment.
- **The API had to be told who is calling.** `capacitor://localhost` (iOS) and
  `https://localhost` (Android) are answered by name, never `*`: these routes
  read bearer tokens and open Stripe sessions. The list said `http://localhost`
  for Android until 2026-09-30, and every `/api` call from that shell failed.
- **A shell's origin is not the app's address.** The demo's seed assets are
  built on the deployment's own URL, never on the caller's `Origin`. A share
  link's address is the public site's and asks no request anything — a link
  made on a phone used to point at the phone.
- **Sign in with Google could not come back to a page.** It leaves through the
  system browser and returns through `com.cloudstorage.app://auth/callback`.

### Two settings that live outside this repository

Email and password sign-in works on the device as built. Google does not until
both of these are in place:

1. **Supabase → Authentication → URL Configuration**: add
   `com.cloudstorage.app://auth/callback` to the redirect allow-list.
2. **Google Cloud console**: add an iOS OAuth client for the bundle id
   `com.cloudstorage.app`.

### If `codesign` refuses the bundle

> `App.app: resource fork, Finder information, or similar detritus not allowed`

This repository lives in an iCloud-synced folder, and the file provider stamps
`com.apple.FinderInfo` on directories it syncs — including the ones
`npx cap run ios` creates under `ios/DerivedData`, which codesign then refuses.
Xcode's own derived-data location is outside the synced tree, so opening the
project and pressing Run works; the CLI's in-project path is what fails. To
stay on the command line, point the build somewhere else:

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "id=<simulator id>" -derivedDataPath ~/Library/Developer/Xcode/DerivedData/CloudStorage build
```

### Android

`android/` is in the repository and the app runs: built with Capacitor 8 against
JDK 21 and the Android 35 SDK, launched on a Pixel 7 emulator running Android 15.

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

**Requirements**: a JDK 21 and the Android SDK — `brew install openjdk@21` and
`brew install --cask android-commandlinetools`, then `sdkmanager` for
`platform-tools`, `platforms;android-35`, `build-tools;35.0.0`, `emulator` and a
system image. Android Studio is not needed to build or run; it is only an editor.

**Sign-in needed the one native thing iOS already had.** An `intent-filter` in
`AndroidManifest.xml` for `com.cloudstorage.app://auth/callback` — what
`CFBundleURLTypes` does on iOS. Without it Google sign-in leaves the app and
never comes back. Nothing else needed changing: `apiUrl()` had already solved
the relative-`/api` problem for both shells.

<img src="screenshots/android-login.png" alt="The app running on a Pixel 7 emulator: the sign-in card, Sign in with Google, and Just looking? Open a demo account" width="320">

**About the band across the top of that screenshot.** It is not the app. Capacitor
hands the display cutouts to CSS only when the WebView is at version 140 or
newer; below that it insets the WebView itself, deliberately, to work around a
Chromium safe-area bug. The Android 15 emulator image ships WebView **124**, so
it takes the older path. `StatusBar.setOverlaysWebView` cannot override it — that
API is implemented with `SYSTEM_UI_FLAG_*` constants which stopped having any
effect at API 35, and calling it was removed for reading as though it worked.

**Not done**: publication. That needs a Play Console account, and the app is not
for sale. [`docs/store-submission.md`](store-submission.md) is the checklist
for if that changes — what is already done, what each store's privacy form wants,
and the two items that cannot be started without paying.
