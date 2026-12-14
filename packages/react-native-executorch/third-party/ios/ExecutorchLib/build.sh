#!/bin/bash

# Builds ExecutorchLib.xcframework for iOS and iOS Simulator, plus separate
# static xcframeworks for optional backends (xnnpack, coreml, mlx).
#
# This script:
# 1. Cleans previous builds
# 2. Archives the framework for iOS device (arm64)
# 3. Archives the framework for iOS Simulator (arm64)
# 4. Combines both archives into a single .xcframework
# 5. Creates XnnpackBackend.xcframework from the backend .a files, prelinked
#    by prelink-xnnpack.sh so none of its symbols are global
# 6. Creates CoreMLBackend.xcframework from the backend .a files
# 7. Creates MLXBackend.xcframework from the backend .a file (iOS device only —
#    the iOS simulator cannot drive MLX-on-Metal, so no simulator slice is built)
#
# Output:
#   ./output/ExecutorchLib.xcframework
#   ./output/XnnpackBackend.xcframework
#   ./output/CoreMLBackend.xcframework
#   ./output/MLXBackend.xcframework
#
# Usage: ./build.sh

set -euo pipefail

# --- Configuration ---
PROJECT_NAME="ExecutorchLib"
SCHEME_NAME="ExecutorchLib"
OUTPUT_FOLDER="output"
LIBS_DIR="$(pwd)/../../../third-party/ios/libs/executorch"

# --- Derived Variables ---
BUILD_FOLDER="build"
ARCHIVE_PATH_IOS="$BUILD_FOLDER/$SCHEME_NAME-iOS"
ARCHIVE_PATH_SIMULATOR="$BUILD_FOLDER/$SCHEME_NAME-iOS_Simulator"
FRAMEWORK_NAME="$SCHEME_NAME.framework"
XCFRAMEWORK_NAME="$SCHEME_NAME.xcframework"
XCFRAMEWORK_PATH="$OUTPUT_FOLDER/$XCFRAMEWORK_NAME"

# --- KleidiAI ---
# libkernels_torchao and libbackend_xnnpack both reference kai_* symbols. The
# framework is a dylib that links the standalone libkleidiai_<platform>.a, but
# does not re-export it, so libbackend_xnnpack (its own force_loaded
# xcframework) must carry the kai_* objects itself. ExecuTorch 1.4.1 folded them
# into libbackend_xnnpack and shipped no standalone archive; 1.6 ships them only
# standalone. Fill in whichever side is missing.
for platform in ios simulator; do
  kleidiai="$LIBS_DIR/libkleidiai_$platform.a"
  xnnpack="$LIBS_DIR/libbackend_xnnpack_$platform.a"

  if [ ! -f "$xnnpack" ]; then
    continue
  fi

  if [ ! -f "$kleidiai" ]; then
    echo "Rebuilding $(basename "$kleidiai") from $(basename "$xnnpack")"
    staging=$(mktemp -d)
    (
      cd "$staging"
      ar x "$xnnpack"
      kai_objects=$(ls | grep -i '^kai_' || true)
      if [ -z "$kai_objects" ]; then
        echo "  No kai_* objects found; leaving it to the linker to complain." >&2
        exit 0
      fi
      # shellcheck disable=SC2086
      xcrun ar rcs "$kleidiai" $kai_objects
    )
    rm -rf "$staging"
  elif ! ar t "$xnnpack" | grep -qi '^kai_'; then
    echo "Merging $(basename "$kleidiai") into $(basename "$xnnpack")"
    merged=$(mktemp)
    xcrun libtool -static -no_warning_for_no_symbols -o "$merged" "$xnnpack" "$kleidiai" 2>/dev/null
    mv "$merged" "$xnnpack"
  fi
done

# --- Script ---
rm -rf "$BUILD_FOLDER" "$OUTPUT_FOLDER"
mkdir -p "$OUTPUT_FOLDER"

xcodebuild clean -project "$PROJECT_NAME.xcodeproj" -scheme "$SCHEME_NAME"

xcodebuild archive \
  -project "$PROJECT_NAME.xcodeproj" \
  -scheme "$SCHEME_NAME" \
  -configuration Release \
  -destination "generic/platform=iOS" \
  -archivePath "$ARCHIVE_PATH_IOS" \
  SKIP_INSTALL=NO \
  BUILD_LIBRARY_FOR_DISTRIBUTION=YES \
  CODE_SIGNING_ALLOWED=NO

xcodebuild archive \
  -project "$PROJECT_NAME.xcodeproj" \
  -scheme "$SCHEME_NAME" \
  -configuration Release \
  -destination "generic/platform=iOS Simulator" \
  -archivePath "$ARCHIVE_PATH_SIMULATOR" \
  SKIP_INSTALL=NO \
  BUILD_LIBRARY_FOR_DISTRIBUTION=YES \
  CODE_SIGNING_ALLOWED=NO

xcodebuild -create-xcframework \
  -framework "$ARCHIVE_PATH_IOS.xcarchive/Products/Library/Frameworks/$FRAMEWORK_NAME" \
  -framework "$ARCHIVE_PATH_SIMULATOR.xcarchive/Products/Library/Frameworks/$FRAMEWORK_NAME" \
  -output "$XCFRAMEWORK_PATH"

# --- Build XnnpackBackend.xcframework ---
# CocoaPods requires matching binary names across slices. The backend is
# prelinked with its pthreadpool/cpuinfo and keeps no global symbols, so it
# links next to other libraries that embed XNNPACK (#1700).
STAGING=$(mktemp -d)
mkdir -p "$STAGING/ios" "$STAGING/sim"
./prelink-xnnpack.sh "$LIBS_DIR/libbackend_xnnpack_ios.a" "$LIBS_DIR/libthreadpool_ios.a" ios "$STAGING/ios/libXnnpackBackend.a"
./prelink-xnnpack.sh "$LIBS_DIR/libbackend_xnnpack_simulator.a" "$LIBS_DIR/libthreadpool_simulator.a" ios-simulator "$STAGING/sim/libXnnpackBackend.a"
xcodebuild -create-xcframework \
  -library "$STAGING/ios/libXnnpackBackend.a" \
  -library "$STAGING/sim/libXnnpackBackend.a" \
  -output "$OUTPUT_FOLDER/XnnpackBackend.xcframework"

# --- Build CoreMLBackend.xcframework ---
cp "$LIBS_DIR/libbackend_coreml_ios.a" "$STAGING/ios/libCoreMLBackend.a"
cp "$LIBS_DIR/libbackend_coreml_simulator.a" "$STAGING/sim/libCoreMLBackend.a"
xcodebuild -create-xcframework \
  -library "$STAGING/ios/libCoreMLBackend.a" \
  -library "$STAGING/sim/libCoreMLBackend.a" \
  -output "$OUTPUT_FOLDER/CoreMLBackend.xcframework"

# --- Build MLXBackend.xcframework (iOS device only) ---
# MLX uses Metal APIs absent from iPhoneSimulator.sdk and the iOS simulator
# cannot drive MLX-on-Metal, so we build and ship the device slice only.
if [ -f "$LIBS_DIR/libbackend_mlx_ios.a" ]; then
  cp "$LIBS_DIR/libbackend_mlx_ios.a" "$STAGING/ios/libMLXBackend.a"
  xcodebuild -create-xcframework \
    -library "$STAGING/ios/libMLXBackend.a" \
    -output "$OUTPUT_FOLDER/MLXBackend.xcframework"
  echo "Built MLXBackend.xcframework (device slice only)"
else
  echo "Skipped MLXBackend.xcframework (libbackend_mlx_ios.a not present)"
fi
rm -rf "$STAGING"

echo "Done! Output:"
echo "  $OUTPUT_FOLDER/ExecutorchLib.xcframework"
echo "  $OUTPUT_FOLDER/XnnpackBackend.xcframework"
echo "  $OUTPUT_FOLDER/CoreMLBackend.xcframework"
[ -d "$OUTPUT_FOLDER/MLXBackend.xcframework" ] && echo "  $OUTPUT_FOLDER/MLXBackend.xcframework" || true
