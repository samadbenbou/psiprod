# PSIPROD mobile app

The iPhone and Android app of PSIPROD: the admin, Mail and Calendar in one place, with a home page and a tab bar.
Made with [Ionic](https://ionicframework.com) and [Capacitor](https://capacitorjs.com).

- The screens are in `frontend/src/mobile/` and are part of the website, at **psiprod.com/app**.
- This folder holds the two native apps (`android/`, `ios/`). They open psiprod.com/app, so a change of the admin,
  Mail or Calendar is in the app as soon as `main` is deployed: no new version to install.
- A new version is only needed when something changes in this folder (icon, name, permissions, plugins).
- `icon.svg` is the source of the icons of the website, the phones and the Mac (`mac/icon.png`). An iPhone icon added from Safari
  keeps its old picture until the person adds it again.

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

### Updates from inside the app

The app shows a popup when a newer version is published (`frontend/src/mobile/UpdatePopup.tsx`). From **1.3.0**, Android
downloads and installs it itself (`AppUpdatePlugin.java`): the phone asks once to allow PSIPROD to install apps, may ask to
confirm, then closes the app. Older versions open app.psiprod.com. On iPhone the popup opens TestFlight.

## iPhone app

Apple does not allow installing an app from a downloaded file: it goes through TestFlight, then the App Store. Until the
keys below exist, GitHub only checks that the app builds.

1. Join the Apple Developer Program, then at developer.apple.com create the App ID `com.psiprod.app` with *Push
   Notifications* and *Associated Domains*, and a key for *Apple Push Notifications service (APNs)*.
2. In App Store Connect, create the app with that App ID, and a team API key with the *Admin* role.
3. GitHub secrets: `APPLE_TEAM_ID`, `APP_STORE_KEY_ID`, `APP_STORE_ISSUER_ID`, `APP_STORE_KEY` (content of the .p8 file).
4. Vercel variables: `APPLE_TEAM_ID`, `APNS_KEY_ID`, `APNS_KEY` (content of the .p8 file); then redeploy.
5. GitHub → Actions → *Mobile app* → *Run workflow* on `main` sends the app to TestFlight.

After that, each new version goes to TestFlight by itself. A TestFlight build ends after 90 days: run the workflow again
before then if no new version came out.

## Notifications

New mail, team events, website messages, live chat and applications (`api/_lib/push.js`). Each person turns them on from
the home page of the app.

- **App added to the home screen** (iPhone with iOS 16.4 or later, Android): works without any account.
- **Installed Android app**: goes through Firebase, which is free.
  1. In the [Firebase console](https://console.firebase.google.com), create a project and add an Android app with the
     package name `com.psiprod.app`. Download `google-services.json` to `mobile/android/app/` and commit it: every
     installed app contains it, it is not a secret.
  2. The site signs in to Firebase without a key: Google trusts the identity that Vercel gives to the production site
     (Workload Identity Federation). For another Firebase project, change the names in `api/_lib/push.js` and run this in
     [Cloud Shell](https://shell.cloud.google.com), with `P` the project id and `N` its number:

     ```sh
     SA=firebase-adminsdk-fbsvc@$P.iam.gserviceaccount.com
     S=owner:samadbenbou:project:psiprod:environment:production
     gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com fcm.googleapis.com --project=$P
     gcloud iam workload-identity-pools create vercel --project=$P --location=global --display-name=Vercel
     gcloud iam workload-identity-pools providers create-oidc vercel --project=$P --location=global --workload-identity-pool=vercel --issuer-uri=https://oidc.vercel.com/samadbenbou --attribute-mapping=google.subject=assertion.sub --attribute-condition="assertion.sub=='$S'"
     gcloud iam service-accounts add-iam-policy-binding $SA --project=$P --role=roles/iam.workloadIdentityUser --member="principal://iam.googleapis.com/projects/$N/locations/global/workloadIdentityPools/vercel/subject/$S"
     ```

     `https://psiprod.com/api/push` then says `"firebase": true`, or which step was refused.
  3. Publish version **1.2.0** or later. Older versions do not contain the Firebase file, so the app does not offer
     notifications there.
- **iPhone app from TestFlight / the App Store**: straight to Apple, once `APNS_KEY`, `APNS_KEY_ID` and `APPLE_TEAM_ID`
  are set in Vercel (see *iPhone app*).

## Face ID and fingerprint

The admin, Mail and Calendar sign in with passkeys (WebAuthn, `api/_lib/security.js`), turned on from the home page.

- **App added to the home screen**: works without any setup.
- **Android app**: from version **1.3.0** (`MainActivity.java`). Android checks
  `frontend/public/.well-known/assetlinks.json`, which names the certificate that signs the app. If the certificate
  ever changes, change that file and `ANDROID_ORIGIN` in `security.js` too.
- **iPhone app from TestFlight / the App Store**: through `App.entitlements` and
  `/.well-known/apple-app-site-association`, once `APPLE_TEAM_ID` is set in Vercel (see *iPhone app*).
- Where it cannot be used yet, the home page and the sign-in screens say why (older app: update it first).

## Work on it

Needs Node 24. `npm install`, then `npx cap sync` after each change of `capacitor.config.json`, `www/` or a plugin.
Keep the `@capacitor/*` plugins at the same major version here and in `frontend/package.json`.

`www/offline.html` is the only page inside the app; it is shown when the phone has no connection.
