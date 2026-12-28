#!/usr/bin/env bash
# Gets the browsers for `npm run playtest`, without sudo and without touching
# the rest of the computer: everything goes in git-ignored folders here.
#
# Browsers need system libraries that a server usually doesn't have. On Ubuntu
# this downloads those packages and unpacks them next to the browsers. On a
# desktop computer the first step alone is normally enough.
set -euo pipefail
cd "$(dirname "$0")/.."

export PLAYWRIGHT_BROWSERS_PATH="$PWD/.browsers"
export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
npx playwright install chromium webkit

command -v apt-get dpkg-deb > /dev/null || exit 0

libs="$PWD/.browser-libs"
rm -rf "$libs"
mkdir -p "$libs/debs"
wanted=$(npx playwright install-deps --dry-run chromium webkit 2>&1 \
  | grep -oE '\b(lib[a-z0-9.+-]+|fontconfig|glib-networking)\b' | sort -u \
  | while read -r name; do apt-cache show "$name" > /dev/null 2>&1 && echo "$name"; done || true)
[ -n "$wanted" ] || { echo "Nothing is missing."; exit 0; }

# -s only simulates the install, to find out what else those packages need.
packages=$(apt-get -s install --no-install-recommends $wanted | awk '/^Inst/ { print $2 }')
(cd "$libs/debs" && apt-get download $packages)
for package in "$libs"/debs/*.deb; do dpkg-deb -x "$package" "$libs/root"; done

# A color emoji font, so the pictures look like they do on a phone.
(cd "$libs/debs" && apt-get download fonts-noto-color-emoji)
dpkg-deb -x "$libs"/debs/fonts-noto-color-emoji*.deb "$libs/root"
cat > "$libs/fonts.conf" << XML
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>/usr/share/fonts</dir>
  <dir>$libs/root/usr/share/fonts</dir>
  <cachedir>$libs/font-cache</cachedir>
</fontconfig>
XML
rm -r "$libs/debs"

# WebKit only looks in its own folder, so link the libraries there.
for webkit in .browsers/webkit-*/minibrowser-wpe/sys/lib; do
  for lib in "$libs"/root/usr/lib/*-linux-gnu/{,pulseaudio/,blas/,lapack/}*.so*; do
    target="$webkit/$(basename "$lib")"
    [ -e "$target" ] || ln -sf "$lib" "$target"
  done
done
echo "Done. Start the game with 'npm run dev', then run 'npm run playtest'."
