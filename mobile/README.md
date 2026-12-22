# PSIPROD mobile app

The iPhone and Android app of PSIPROD: the admin, Mail and Calendar in one place, with a home page and a tab bar.
Made with [Ionic](https://ionicframework.com) and [Capacitor](https://capacitorjs.com).

- The screens are in `frontend/src/mobile/` and are part of the website, at **psiprod.com/app**.
- This folder holds the two native apps (`android/`, `ios/`). They open psiprod.com/app, so a change of the admin,
  Mail or Calendar is in the app as soon as `main` is deployed: no new version to install.
- A new version is only needed when something changes in this folder (icon, name, permissions, plugins).

## Install it

**https://app.psiprod.com** has the Android app and the steps for iPhone.

- **Android:** the page offers the latest GitHub release. An installed app shows a notice when a newer one exists.
- **iPhone:** psiprod.com/app in Safari → *Share* → *Add to Home Screen*. It is always up to date. For the App Store or
  TestFlight: an Apple Developer account and a Mac with Xcode, then `npm install`, `npx cap sync ios`,
  `npx cap open ios`, choose the team in *Signing & Capabilities*, and *Product → Archive*.

## Publish a new Android version

Raise `version` in `mobile/package.json` and push to `main`. The *Mobile app* workflow signs the app and publishes it.

It needs the `ANDROID_SIGNING_KEY` secret (`password:base64 of the PKCS12 keystore`). Keep a copy of that key: Android only
installs an update signed with the same key, so without it everyone would have to uninstall the app first.

Without the secret, the workflow leaves the unsigned app in a draft release. Sign it with `apksigner` and the same key,
replace the file by `PSIPROD.apk` and publish the draft.

## Notifications

New mail, team events, website messages, live chat and applications (`api/_lib/push.js`). Each person turns them on from
the home page of the app.

- **App added to the home screen** (iPhone with iOS 16.4 or later, Android): works without any account.
- **Installed Android app**: goes through Firebase, which is free.
  1. In the [Firebase console](https://console.firebase.google.com), create a project and add an Android app with the
     package name `com.psiprod.app`. Download `google-services.json` to `mobile/android/app/` and commit it: every
     installed app contains it, it is not a secret.
  2. *Project settings → Service accounts → Generate new private key*. This file **is a secret**: put its content in the
     `FIREBASE_SERVICE_ACCOUNT` environment variable of Vercel, never in this repository, then redeploy.
  3. Publish version **1.1.0** or later. Older versions do not contain the Firebase file, so the app does not offer
     notifications there.
- **iPhone app from the App Store**: not connected yet. It needs an Apple Developer account and a push key.

## Work on it

Needs Node 24. `npm install`, then `npx cap sync` after each change of `capacitor.config.json`, `www/` or a plugin.
Keep the `@capacitor/*` plugins at the same major version here and in `frontend/package.json`.

`www/offline.html` is the only page inside the app; it is shown when the phone has no connection.
