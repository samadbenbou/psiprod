# PSIPROD for Mac

The admin, Mail and Calendar in their own Mac app, for Apple and Intel Macs with macOS 12 or later. `main.swift` is a
window around psiprod.com: every deployment of the site updates it. A new version is only needed when this folder changes.

- **Build:** `./build.sh` on a Mac makes `build/PSIPROD-Mac-<version>.dmg`.
- **Publish:** raise both versions in `Info.plist` on `main`. `.github/workflows/mac.yml` builds it, opens it on a Mac, and
  adds it to the latest release, where app.psiprod.com finds it. The installed app then announces it.
- **First opening:** the app is not signed with a paid Apple account, so macOS says it cannot verify it. Press *Done*, then
  System Settings → Privacy & Security → *Open Anyway*. Once per version. An Apple Developer account (signing and
  notarization) removes this step.
- **Not possible without that account:** Touch ID sign-in and notifications while the app is closed. The pages hide them;
  sign in with the password. Both work in Safari and Chrome on the same Mac.
