#!/usr/bin/env bash
# publish-libs-release.sh
#
# Publishes the native libs release v${nativeLibsVersion}-libs. A published
# release is immutable, so the assets go up as a draft first; the draft is
# downloaded back and checked, and only a clean, complete draft is published.
#
# Run from the package root (packages/react-native-executorch/):
#   ./scripts/publish-libs-release.sh [dir]   # dir defaults to dist-artifacts/
#
# Env:
#   REPO=owner/name   release repo (default software-mansion/react-native-executorch)
#   TARGET=<ref>      commit or branch the tag points at (default: the repo's default branch)
#   YES=1             publish without asking

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PACKAGE_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CHECK="$SCRIPT_DIR/check-release-artifacts.js"

DIR="${1:-$PACKAGE_ROOT/dist-artifacts}"
REPO="${REPO:-software-mansion/react-native-executorch}"
LIBS_VERSION=$(node -p "require('$PACKAGE_ROOT/package.json').nativeLibsVersion")
TAG="v${LIBS_VERSION}-libs"

if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  echo "error: $TAG already exists on $REPO. Published releases are immutable:" >&2
  echo "pick a new nativeLibsVersion. Delete a leftover draft with:" >&2
  echo "  gh release delete $TAG --yes --repo $REPO" >&2
  exit 1
fi

echo "==> Checking $DIR"
node "$CHECK" --complete "$DIR"

echo "==> Uploading $TAG as a draft"
target_args=()
if [ -n "${TARGET:-}" ]; then target_args=(--target "$TARGET"); fi
gh release create "$TAG" "$DIR"/* --draft --prerelease "${target_args[@]+"${target_args[@]}"}" \
  --title "$TAG" \
  --notes "Native lib artifacts for react-native-executorch $LIBS_VERSION." \
  --repo "$REPO"

DOWN=$(mktemp -d)
trap 'rm -rf "$DOWN"' EXIT

fail() {
  echo "error: $1" >&2
  echo "The draft stays unpublished. Fix the assets, delete it and run this again:" >&2
  echo "  gh release delete $TAG --yes --repo $REPO" >&2
  exit 1
}

echo "==> Checking the draft's assets"
gh release download "$TAG" --repo "$REPO" --dir "$DOWN"
if ! diff <(cd "$DIR" && ls | sort) <(cd "$DOWN" && ls | sort); then
  fail "the draft's assets differ from $DIR"
fi
node "$CHECK" --complete "$DOWN" || fail "the draft's assets failed the check"

if [ -z "${YES:-}" ]; then
  read -r -p "Publish $TAG on $REPO? It cannot be changed afterwards. [y/N] " answer
  [ "$answer" = y ] || [ "$answer" = Y ] || { echo "Left $TAG as a draft."; exit 1; }
fi

gh release edit "$TAG" --draft=false --repo "$REPO"
echo "Published https://github.com/$REPO/releases/tag/$TAG"
echo "Promote it when the native surface is final:"
echo "  gh release edit $TAG --prerelease=false --repo $REPO"
