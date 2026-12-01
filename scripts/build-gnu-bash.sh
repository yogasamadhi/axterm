#!/bin/sh
# Build the Bash executable from the GNU source archive and patches beside this script.
set -eu
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
export LC_ALL=C

case "${1:-}" in
  /*) destination=$1 ;;
  *) echo "Usage: sh build-gnu-bash.sh <absolute-executable-path>" >&2; exit 2 ;;
esac

sources=$(cd "$(dirname "$0")" && pwd -P)
cd "$sources"
shasum -a 256 -c gnu-bash-SHA256SUMS
work=$(mktemp -d "${TMPDIR:-/tmp}/axterm-bash.XXXXXX")
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
tar -xzf bash-5.3.tar.gz -C "$work"
cd "$work/bash-5.3"
while read -r digest name; do
  case "$name" in
    bash53-*) patch -f -p0 < "$sources/$name" ;;
  esac
done < "$sources/gnu-bash-SHA256SUMS"

# Match the Electron bundle's macOS 13 minimum. Readline comes from the
# upstream Bash tree and the executable links to macOS system libraries.
env -i PATH="$PATH" HOME="$work" LC_ALL=C CC=/usr/bin/clang CFLAGS="-O2 -g0" \
  MACOSX_DEPLOYMENT_TARGET=13.0 ./configure --disable-nls --without-installed-readline
env -i PATH="$PATH" HOME="$work" LC_ALL=C MACOSX_DEPLOYMENT_TARGET=13.0 make -j4 bash
install -m 0755 bash "$destination"
