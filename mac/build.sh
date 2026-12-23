#!/bin/bash
# Builds mac/build/PSIPROD-Mac-<version>.dmg, for Apple and Intel Macs. Needs a Mac with Xcode's command line tools.
# Signed "ad hoc", without an Apple account: macOS asks for a confirmation at the first opening (see README.md).
set -euo pipefail
cd "$(dirname "$0")"
version="$(plutil -extract CFBundleShortVersionString raw Info.plist)"
rm -rf build
app=build/PSIPROD/PSIPROD.app
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" build/AppIcon.iconset

for arch in arm64 x86_64; do
  swiftc -swift-version 5 -O ${SWIFT_FLAGS:-} -target "$arch-apple-macos12.0" main.swift -o "build/$arch"
done
lipo -create build/arm64 build/x86_64 -output "$app/Contents/MacOS/PSIPROD"

for size in 16 32 128 256 512; do
  sips -z $size $size icon.png --out "build/AppIcon.iconset/icon_${size}x$size.png" > /dev/null
  sips -z $((size * 2)) $((size * 2)) icon.png --out "build/AppIcon.iconset/icon_${size}x$size@2x.png" > /dev/null
done
iconutil -c icns build/AppIcon.iconset -o "$app/Contents/Resources/AppIcon.icns"
cp Info.plist "$app/Contents/Info.plist"

codesign --force --sign - "$app"
codesign --verify --strict --verbose=2 "$app"
ln -s /Applications build/PSIPROD/Applications
hdiutil create -volname PSIPROD -srcfolder build/PSIPROD -format UDZO -ov "build/PSIPROD-Mac-$version.dmg"
