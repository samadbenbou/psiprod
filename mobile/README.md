# PSIPROD mobile app

The iPhone and Android app of PSIPROD: the admin, Mail and Calendar in one place, with a home page and a tab bar.
Made with [Ionic](https://ionicframework.com) and [Capacitor](https://capacitorjs.com).

- The screens are in `frontend/src/mobile/` and are part of the website, at **psiprod.com/app**.
- This folder holds the two native apps (`android/`, `ios/`). They open psiprod.com/app, so a change of the admin,
  Mail or Calendar is in the app as soon as `main` is deployed: no new version to install.
- A new version is only needed when something changes in this folder (icon, name, permissions, plugins).

## Install it

**Android.** GitHub → *Actions* → *Mobile app* → latest run → *Artifacts* → `psiprod-android`. Unzip it, send
`app-debug.apk` to the phone, open it and allow the installation. This is a test version: it is signed with a
temporary key, so uninstall the previous one before you install a newer one.

**iPhone.** Without an Apple Developer account: open psiprod.com/app in Safari → *Share* → *Add to Home Screen*.
For the real app (TestFlight or App Store): an Apple Developer account and a Mac with Xcode, then `npm install`,
`npx cap sync ios`, `npx cap open ios`, choose the team in *Signing & Capabilities*, and *Product → Archive*.

## Work on it

Needs Node 24. `npm install`, then `npx cap sync` after each change of `capacitor.config.json`, `www/` or a plugin.
Keep the `@capacitor/*` plugins at the same major version here and in `frontend/package.json`.

`www/offline.html` is the only page inside the app; it is shown when the phone has no connection.
