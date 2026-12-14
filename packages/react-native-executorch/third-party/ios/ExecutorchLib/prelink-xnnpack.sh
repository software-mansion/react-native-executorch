#!/bin/bash

# Prelinks the XNNPACK backend into a single object whose symbols are all local.
#
# libXnnpackBackend.a is force-loaded into the app binary, so every global in it
# (XNNPACK, KleidiAI, and the pthreadpool/cpuinfo it pulled from
# libthreadpool_*.a) collides with any other static library that embeds the
# same projects (#1700). Here the backend and the pthreadpool/cpuinfo objects
# are linked into one relocatable object with an empty export list, which turns
# every global into a local symbol. Backend registration runs from a static
# initializer, so nothing outside needs a name from it.
#
# The ExecuTorch wrappers in libthreadpool (get_pthreadpool and friends) are
# left out on purpose: XNNPACK then binds to the ones ExecutorchLib.framework
# exports and keeps sharing the runtime's thread pool, as it does today.
#
# Usage: ./prelink-xnnpack.sh <libbackend_xnnpack.a> <libthreadpool.a> <ios|ios-simulator> <out.a>

set -euo pipefail

if [ $# -ne 4 ]; then
  echo "usage: $0 <libbackend_xnnpack.a> <libthreadpool.a> <ios|ios-simulator> <out.a>" >&2
  exit 1
fi

abspath() { echo "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"; }
xnnpack=$(abspath "$1")
threadpool=$(abspath "$2")
platform=$3
out=$4

case "$platform" in
  ios) sdk=iphoneos ;;
  ios-simulator) sdk=iphonesimulator ;;
  *) echo "unknown platform: $platform" >&2; exit 1 ;;
esac
# Matches s.platforms in react-native-executorch.podspec.
min_version=17.0

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir "$work/threadpool"
(cd "$work/threadpool" && ar x "$threadpool")
rm -f "$work"/threadpool/__.SYMDEF*
members=$(ar t "$threadpool" | grep -cv '^__.SYMDEF')
extracted=$(ls "$work/threadpool" | wc -l | tr -d ' ')
if [ "$members" != "$extracted" ]; then
  echo "$threadpool has duplicate member names ($members members, $extracted extracted)" >&2
  exit 1
fi
for object in "$work"/threadpool/*.o; do
  if nm -gU "$object" | grep -q ' __ZN10executorch'; then
    rm "$object"
  fi
done

: > "$work/no-exports.txt"
xcrun ld -r -arch arm64 \
  -platform_version "$platform" "$min_version" "$(xcrun --sdk "$sdk" --show-sdk-version)" \
  -exported_symbols_list "$work/no-exports.txt" \
  -force_load "$xnnpack" "$work"/threadpool/*.o \
  -o "$work/XnnpackBackend.o"

object="$work/XnnpackBackend.o"
if [ -n "$(nm -gU "$object")" ]; then
  echo "prelinked object still exports symbols:" >&2
  nm -gU "$object" | head >&2
  exit 1
fi
if nm -u "$object" | grep -qE '^_(xnn|kai|cpuinfo|pthreadpool)_'; then
  echo "prelinked object has unresolved XNNPACK/KleidiAI/cpuinfo/pthreadpool symbols:" >&2
  nm -u "$object" | grep -E '^_(xnn|kai|cpuinfo|pthreadpool)_' | head >&2
  exit 1
fi
if ! nm -u "$object" | grep -q 'threadpool15get_pthreadpoolEv$'; then
  echo "prelinked object no longer takes get_pthreadpool from ExecutorchLib" >&2
  exit 1
fi
if ! otool -l "$object" | grep -q '__mod_init_func'; then
  echo "prelinked object lost its static initializer (backend registration)" >&2
  exit 1
fi

rm -f "$out"
xcrun libtool -static -no_warning_for_no_symbols -o "$out" "$object"
echo "Prelinked $(basename "$out") ($platform): 0 global symbols"
