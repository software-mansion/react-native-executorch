/**
 * On-demand native library downloader
 *
 * Runs at postinstall time. Downloads prebuilt native artifacts from GitHub Releases
 * and extracts them into third-party/ so the existing CMakeLists.txt / podspec
 * can find them at build time without any other changes.
 *
 * Artifacts are versioned independently of the npm package and live on their own
 * GitHub Release tagged `v${nativeLibsVersion}-libs` (pinned via `nativeLibsVersion`
 * in package.json). Artifact layout on that release (e.g. tag v0.10.0-libs):
 *
 *   headers.tar.gz                   -- ExecuTorch + c10 + torch + tokenizers + opencv
 *                                       headers (platform-independent; always downloaded)
 *   core-android-arm64-v8a.tar.gz    -- libexecutorch.so (+ executorch.jar) for arm64;
 *                                       pthreadpool and cpuinfo are statically linked in
 *   core-android-x86_64.tar.gz       -- libexecutorch.so for x86_64
 *   core-ios.tar.gz                  -- ExecutorchLib.xcframework
 *   opencv-android-arm64-v8a.tar.gz  -- OpenCV for arm64
 *   opencv-android-x86_64.tar.gz     -- OpenCV for x86_64
 *   opencv-ios.tar.gz                -- OpenCV xcframework
 *   xnnpack-android-arm64-v8a.tar.gz -- libxnnpack_executorch_backend.so (Android)
 *   xnnpack-android-x86_64.tar.gz
 *   xnnpack-ios.tar.gz               -- XnnpackBackend.xcframework (iOS)
 *   vulkan-android-arm64-v8a.tar.gz  -- libvulkan_executorch_backend.so (Android only)
 *   vulkan-android-x86_64.tar.gz
 *   qnn-android-arm64-v8a.tar.gz     -- libqnn_executorch_backend.so (Android arm64 only)
 *   coreml-ios.tar.gz                -- CoreMLBackend.xcframework (iOS only)
 *   mlx-ios.tar.gz                   -- MLXBackend.xcframework + mlx.metallib (iOS only)
 *
 * Each tarball extracts into third-party/android/libs/ or third-party/ios/
 * preserving the existing directory structure so CMakeLists/podspec need no changes.
 *
 * User configuration (in the app's package.json) — three optional arrays, all merged into a single set:
 *   "react-native-executorch": {
 *     "backends": ["xnnpack", "coreml", "mlx", "vulkan", "qnn"],
 *     "libs":     ["opencv", "phonemis"],
 *     "features": ["llm", "textToSpeech", "objectDetection"]
 *   }
 *
 *   `features` is sugar — each one expands to a set of backends + libs via FEATURE_MAP below.
 *   If no `react-native-executorch` block is present, every backend and lib defaults to ON,
 *   except qnn, which is opt-in only (see below).
 *
 * Recognized values:
 *   backends:  xnnpack, coreml (iOS), mlx (iOS), vulkan (Android), qnn (Android arm64)
 *   libs:      opencv, phonemis
 *   features:  llm, multimodalLLM, speechToText, textToSpeech, vad, privacyFilter, translation,
 *              textEmbeddings, imageEmbeddings, gemmaEmbeddings, decisionMaking,
 *              classification, objectDetection, depthEstimation, semanticSegmentation, instanceSegmentation,
 *              ocr, verticalOCR, keypointDetection, styleTransfer, textToImage, segmentAnything,
 *              inpainting, tokenizer
 *
 * Platform applicability:
 *   opencv      Android + iOS — downloaded artifact
 *   phonemis    Android + iOS — built from in-tree source at third-party/common/phonemis (git submodule);
 *                               this toggle only gates compilation (RNE_ENABLE_PHONEMIS), no download.
 *   xnnpack     Android (libxnnpack_executorch_backend.so) + iOS (XnnpackBackend.xcframework)
 *   coreml      iOS only — toggles CoreMLBackend.xcframework.
 *   mlx         iOS only — toggles MLXBackend.xcframework + mlx.metallib resource.
 *   vulkan      Android only — toggles libvulkan_executorch_backend.so.
 *   qnn         Android arm64 only — toggles libqnn_executorch_backend.so and the Qualcomm
 *               runtime (Maven com.qualcomm.qti:qnn-runtime). Opt-in: the runtime adds tens of
 *               MB to the APK, so an app without a config block does not get it.
 *
 * Environment variables:
 *   RNET_SKIP_DOWNLOAD=1           -- skip download entirely (for CI with pre-cached libs)
 *   RNET_HEADERS_ONLY=1            -- fetch only headers.tar.gz, no native libs
 *                                     (e.g. clang-tidy / IDE tooling needing include paths)
 *   RNET_NO_X86_64=1              -- skip the android-x86_64 (emulator) ABI
 *   RNET_LIBS_CACHE_DIR=/path      -- use custom cache dir instead of default
 *   RNET_TARGET=android-arm64      -- force specific target (skip auto-detection)
 *   RNET_BASE_URL=http://localhost:8080  -- override base URL (useful for local testing:
 *                                           cd dist-artifacts && python3 -m http.server 8080)
 *   GITHUB_TOKEN=ghp_xxx               -- GitHub token for accessing draft releases
 */

'use strict';

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createHash, randomBytes } = require('crypto');
const { Buffer } = require('buffer');

// ---- Config ----------------------------------------------------------------

// The native artifacts are versioned independently of the npm package: they
// live on their own GitHub Release tagged `v${LIBS_VERSION}-libs` and are pinned
// here via `nativeLibsVersion` in package.json. The two lines coincide on a minor
// cut (core v0.10.0 <-> libs v0.10.0-libs) but drift on patches — a core-only fix
// keeps the pin (no re-upload), an assets-only fix bumps the pin in a core
// release. The `-libs` suffix keeps the tags distinct when the numbers match.
const LIBS_VERSION = require('../package.json').nativeLibsVersion;
if (!process.env.RNET_BASE_URL && !LIBS_VERSION) {
  throw new Error(
    '[react-native-executorch] Missing "nativeLibsVersion" in package.json — cannot resolve the ' +
      'native artifacts release. Set it to the libs version to pin, or set RNET_BASE_URL to override.'
  );
}
const GITHUB_REPO = 'software-mansion/react-native-executorch';
const BASE_URL =
  process.env.RNET_BASE_URL ||
  `https://github.com/${GITHUB_REPO}/releases/download/v${LIBS_VERSION}-libs`;

const PACKAGE_ROOT = path.resolve(__dirname, '..');
const THIRD_PARTY_DIR = path.join(PACKAGE_ROOT, 'third-party');

const DEFAULT_CACHE_DIR = path.join(
  require('os').homedir(),
  '.cache',
  'react-native-executorch',
  LIBS_VERSION
);
const CACHE_DIR = process.env.RNET_LIBS_CACHE_DIR || DEFAULT_CACHE_DIR;

// ---- User config -----------------------------------------------------------

const ALL_BACKENDS = ['xnnpack', 'coreml', 'mlx', 'vulkan', 'qnn'];
// What an app without a config block gets. qnn stays out: it pulls the
// Qualcomm runtime from Maven, which is far larger than any other backend and
// only pays off on Snapdragon devices.
const DEFAULT_BACKENDS = ALL_BACKENDS.filter((b) => b !== 'qnn');
const ALL_LIBS = ['opencv', 'phonemis'];

// features -> { backends, libs }
// Backend lists are the union of what at least one model in that family ships
// today (per src/models.ts). When a new variant lands for a model that adds
// e.g. coreml or vulkan support, bump the family here. Leaving one out is not
// only a missed optimization: `models.<task>.<MODEL>.DEFAULT` resolves to the
// fastest export the device can actually run, so a backend that never gets
// downloaded silently drops that model back to XNNPACK. The registry test
// `feature map` in __tests__/api/modelVariants.test.ts holds this in sync.
const FEATURE_MAP = {
  // Text-only LLMs ship xnnpack + mlx (Gemma 4 ships an MLX iOS export) and
  // vulkan (Gemma 4 E2B ships a Vulkan export).
  llm: { backends: ['xnnpack', 'mlx', 'vulkan'], libs: [] },
  // Multimodal LLMs add vulkan (Gemma-3-multimodal ships a Vulkan export) and
  // mlx (Gemma 4 ships an MLX iOS export); the vision encoder needs opencv.
  multimodalLLM: { backends: ['xnnpack', 'mlx', 'vulkan'], libs: ['opencv'] },
  // Privacy filter classifiers ship xnnpack + an MLX iOS export.
  privacyFilter: { backends: ['xnnpack', 'mlx'], libs: [] },
  // Whisper ships xnnpack, coreml, an MLX iOS export and a Vulkan Android one;
  // Qwen3-ASR's MLX file also needs coreml, which runs its audio tower.
  speechToText: { backends: ['xnnpack', 'coreml', 'mlx', 'vulkan'], libs: [] },
  // Kokoro ships xnnpack + coreml; Supertonic adds an MLX iOS export and a
  // Vulkan Android one.
  textToSpeech: {
    backends: ['xnnpack', 'coreml', 'mlx', 'vulkan'],
    libs: ['phonemis'],
  },
  // FSMN VAD — xnnpack only.
  vad: { backends: ['xnnpack'], libs: [] },
  // Opus-MT ships xnnpack int8 only: it beat Core ML, MLX and Vulkan on device.
  translation: { backends: ['xnnpack', 'mlx'], libs: [] },
  // The MiniLM/CLIP-text/distiluse family ships coreml alongside xnnpack,
  // LFM2.5-Embedding and distiluse add MLX iOS exports, and every sentence
  // transformer now ships a vulkan Android export.
  textEmbeddings: { backends: ['xnnpack', 'coreml', 'mlx', 'vulkan'], libs: [] },
  // CLIP's vision encoder ships xnnpack, coreml and mlx, plus a vulkan Android
  // export.
  imageEmbeddings: { backends: ['xnnpack', 'coreml', 'mlx', 'vulkan'], libs: ['opencv'] },
  decisionMaking: { backends: ['xnnpack', 'coreml', 'mlx'], libs: ['opencv'] },
  // EmbeddingGemma uses OpenCV for image inputs. The MLX variants also need
  // Core ML or XNNPACK for the vision encoder.
  gemmaEmbeddings: { backends: ['xnnpack', 'coreml', 'mlx'], libs: ['opencv'] },
  // EfficientNet ships xnnpack + coreml.
  classification: { backends: ['xnnpack', 'coreml'], libs: ['opencv'] },
  // YOLO is xnnpack-only, ssdlite/rf_detr add coreml, and YOLO26 + RF-DETR
  // nano ship vulkan Android exports → union.
  objectDetection: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // Keypoint detection (#1280): BlazeFace + YOLO26-pose ship xnnpack; RF-DETR
  // keypoint and the face mesh (#1140) add coreml, and BlazeFace, YOLO26-pose
  // and RF-DETR keypoint add vulkan Android exports → union.
  // (Named to track the useKeypointDetector hook; main calls this poseEstimation.)
  keypointDetection: {
    backends: ['xnnpack', 'coreml', 'vulkan'],
    libs: ['opencv'],
  },
  // Depth Anything V2, V3 and ZipDepth ship xnnpack, coreml and vulkan.
  depthEstimation: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // DeepLab/FCN/LR-ASPP/selfie ship xnnpack + coreml; U2NetP adds vulkan.
  semanticSegmentation: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // YOLO-seg xnnpack-only, rf_detr-seg/fastsam add coreml, and all three ship
  // vulkan Android exports → union.
  instanceSegmentation: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // PP-OCRv6 (DBNet + SVTR) ships xnnpack, coreml and vulkan → union.
  ocr: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  verticalOCR: { backends: ['xnnpack'], libs: ['opencv'] },
  // All style-transfer presets ship xnnpack, coreml and a vulkan Android export.
  styleTransfer: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // SDXS ships xnnpack, coreml and a vulkan Android export.
  textToImage: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // MI-GAN ships xnnpack, coreml and a vulkan Android export.
  inpainting: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // FastSAM ships xnnpack, coreml and a vulkan Android export.
  segmentAnything: { backends: ['xnnpack', 'coreml', 'vulkan'], libs: ['opencv'] },
  // Tokenizer is pure-CPU string ops resolved from libexecutorch; needs no
  // backend or extra lib. Listed so a tokenizer-only app can opt into core only.
  tokenizer: { backends: [], libs: [] },
};

/**
 * The `react-native-executorch` block, and the package.json it came from.
 *
 * Two places are tried, in order:
 *
 *   1. INIT_CWD - where the install was invoked. For a single-app project that
 *      is the app itself.
 *   2. Each package.json above this package. In a workspace, `yarn install` is
 *      run at the root, so INIT_CWD points there and a block in
 *      `apps/mobile/package.json` would never be seen. When the app keeps its
 *      own node_modules (pnpm, nohoist), walking up from here lands on the app.
 *
 * A hoisted workspace resolves to the root either way, which is where the block
 * has to live in that layout - there is no way to tell which of several apps a
 * root install was meant for.
 * @returns The block and the path of the package.json holding it, or both
 * `undefined` when no manifest declares one.
 */
function findUserConfig() {
  const candidates = [];
  const initCwd = process.env.INIT_CWD || process.env.npm_config_local_prefix;
  if (initCwd) candidates.push(initCwd);

  // `__dirname` is <somewhere>/node_modules/react-native-executorch/scripts.
  let dir = path.resolve(__dirname, '..', '..', '..');
  for (let i = 0; i < 6; i++) {
    if (!candidates.includes(dir)) candidates.push(dir);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  for (const root of candidates) {
    const manifest = path.join(root, 'package.json');
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    } catch {
      continue;
    }
    if (parsed['react-native-executorch'] !== undefined) {
      return { config: parsed['react-native-executorch'], manifest };
    }
  }
  return { config: undefined, manifest: undefined };
}

function readUserConfig() {
  const allOn = () => ({
    backends: [...DEFAULT_BACKENDS],
    libs: [...ALL_LIBS],
    opencvPod: undefined,
  });

  const { config: rneConfig, manifest } = findUserConfig();

  if (rneConfig === undefined) {
    console.log(
      '[react-native-executorch] No `react-native-executorch` block found; enabling all backends + libs.'
    );
    return allOn();
  }
  // Which manifest won matters when it is not the one the user edited - the
  // usual monorepo surprise.
  console.log(`[react-native-executorch] Read build config from ${manifest}`);

  if (rneConfig.extras !== undefined) {
    throw new Error(
      '[react-native-executorch] The legacy `extras` field is no longer supported. ' +
        'Use `backends`, `libs`, and/or `features` instead.'
    );
  }

  const backends = new Set(rneConfig.backends ?? []);
  const libs = new Set(rneConfig.libs ?? []);

  for (const feature of rneConfig.features ?? []) {
    const expansion = FEATURE_MAP[feature];
    if (!expansion) {
      const known = Object.keys(FEATURE_MAP).join(', ');
      throw new Error(
        `[react-native-executorch] Unknown feature "${feature}". Known features: ${known}.`
      );
    }
    expansion.backends.forEach((b) => backends.add(b));
    expansion.libs.forEach((l) => libs.add(l));
  }

  for (const b of backends) {
    if (!ALL_BACKENDS.includes(b)) {
      throw new Error(
        `[react-native-executorch] Unknown backend "${b}". Known: ${ALL_BACKENDS.join(', ')}.`
      );
    }
  }
  for (const l of libs) {
    if (!ALL_LIBS.includes(l)) {
      throw new Error(
        `[react-native-executorch] Unknown lib "${l}". Known: ${ALL_LIBS.join(', ')}.`
      );
    }
  }

  return { backends: [...backends], libs: [...libs], opencvPod: rneConfig.opencvPod };
}

function writeBuildConfig({ backends, libs, opencvPod }) {
  const config = {
    enableOpencv: libs.includes('opencv'),
    enablePhonemis: libs.includes('phonemis'),
    enableXnnpack: backends.includes('xnnpack'),
    enableCoreml: backends.includes('coreml'),
    enableMlx: backends.includes('mlx'),
    enableVulkan: backends.includes('vulkan'),
    enableQnn: backends.includes('qnn'),
  };
  // Which pod provides opencv2 on iOS. Only set when the app asks for a
  // specific one; otherwise the podspec picks, preferring an OpenCV the app
  // already carries so two frameworks named opencv2 never meet.
  if (opencvPod !== undefined) config.opencvPod = opencvPod;
  fs.writeFileSync(
    path.join(PACKAGE_ROOT, 'rne-build-config.json'),
    JSON.stringify(config, null, 2)
  );
  return config;
}

// Warn when a backend is opted in but the build targets only the platform where
// it has no effect (coreml/mlx=iOS-only, vulkan=Android-only). Surfacing it at
// install time is friendlier than the user wondering why an opt-out had no effect.
function warnAboutPlatformAsymmetry({ backends }, targets) {
  const hasAndroid = targets.some((t) => t.startsWith('android'));
  const hasIos = targets.includes('ios');
  if (hasAndroid && !hasIos && backends.includes('coreml')) {
    console.warn(
      '[react-native-executorch] coreml is enabled but the build targets only Android; CoreML is iOS-only and the flag has no effect here.'
    );
  }
  if (hasAndroid && !hasIos && backends.includes('mlx')) {
    console.warn(
      '[react-native-executorch] mlx is enabled but the build targets only Android; the MLX backend is iOS-only and the flag has no effect here.'
    );
  }
  if (hasIos && !hasAndroid && backends.includes('qnn')) {
    console.warn(
      '[react-native-executorch] qnn is enabled but the build targets only iOS; the QNN backend is Android-only and the flag has no effect here.'
    );
  }
  if (hasIos && !hasAndroid && backends.includes('vulkan')) {
    console.warn(
      '[react-native-executorch] vulkan is enabled but the build targets only iOS; the Vulkan backend is Android-only and the flag has no effect here.'
    );
  }
}

// ---- Target detection ------------------------------------------------------

// The iOS artifacts come down on every host, not only on macOS. Expo's
// fingerprint runtime version hashes the whole package root for both platforms,
// so a Mac install that held them and a Linux EAS builder that did not computed
// different Android runtime versions (#1509). They are ~10 MB compressed.
function detectTargets() {
  if (process.env.RNET_TARGET) {
    return [process.env.RNET_TARGET];
  }

  const targets = ['ios', 'android-arm64-v8a'];
  if (!process.env.RNET_NO_X86_64) {
    targets.push('android-x86_64');
  }
  return targets;
}

// ---- Artifact metadata -----------------------------------------------------

// Core artifacts are always downloaded; optional ones only if the backend / lib is enabled.
function getArtifacts(targets, { backends, libs }) {
  const artifacts = [];

  // Headers (ExecuTorch + c10 + torch + tokenizers + opencv) are
  // platform-independent and always needed at build time. The tarball contains
  // an `include/` dir, so it extracts to third-party/include/.
  artifacts.push(makeArtifact('headers', THIRD_PARTY_DIR));

  // RNET_HEADERS_ONLY provisions just the platform-independent headers (no
  // per-target native libs) — e.g. for clang-tidy / IDE tooling that needs the
  // include paths but never links or runs the binaries.
  if (process.env.RNET_HEADERS_ONLY) {
    return artifacts;
  }

  // Existing releases carry the ABI-independent Java API only in arm64 core.
  // Explicit emulator-only installs need that archive too, even with no backends.
  if (
    targets.some((target) => target.startsWith('android')) &&
    !targets.includes('android-arm64-v8a')
  ) {
    artifacts.push(
      makeArtifact('core-android-arm64-v8a', path.join(THIRD_PARTY_DIR, 'android', 'libs'))
    );
  }

  for (const target of targets) {
    const destDir = target.startsWith('android')
      ? path.join(THIRD_PARTY_DIR, 'android', 'libs')
      : path.join(THIRD_PARTY_DIR, 'ios');

    // Core is always needed
    artifacts.push(makeArtifact(`core-${target}`, destDir));

    // iOS OpenCV is provided via CocoaPods (opencv-rne dependency), not a tarball
    if (libs.includes('opencv') && target !== 'ios') {
      artifacts.push(makeArtifact(`opencv-${target}`, destDir));
    }

    // phonemis is built from in-tree source (third-party/common/phonemis submodule);
    // no artifact download required.

    if (backends.includes('xnnpack')) {
      artifacts.push(makeArtifact(`xnnpack-${target}`, destDir));
    }

    // CoreML is iOS only
    if (backends.includes('coreml') && target === 'ios') {
      artifacts.push(makeArtifact(`coreml-${target}`, destDir));
    }

    // MLX is iOS only
    if (backends.includes('mlx') && target === 'ios') {
      artifacts.push(makeArtifact(`mlx-${target}`, destDir));
    }

    // Vulkan is Android only
    if (backends.includes('vulkan') && target.startsWith('android')) {
      artifacts.push(makeArtifact(`vulkan-${target}`, destDir));
    }

    // QNN targets Snapdragon's Hexagon NPU, so it is Android arm64 only
    if (backends.includes('qnn') && target === 'android-arm64-v8a') {
      artifacts.push(makeArtifact(`qnn-${target}`, destDir));
    }
  }

  return artifacts;
}

function makeArtifact(name, destDir) {
  return {
    name,
    url: `${BASE_URL}/${name}.tar.gz`,
    checksumUrl: `${BASE_URL}/${name}.tar.gz.sha256`,
    destDir,
    cacheFile: path.join(CACHE_DIR, `${name}.tar.gz`),
    cacheChecksumFile: path.join(CACHE_DIR, `${name}.tar.gz.sha256`),
  };
}

// ---- Helpers ---------------------------------------------------------------

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

// Writes to a temp file beside `dest` and renames it into place once complete.
// Package managers can run this postinstall for several copies of the package
// at once (a monorepo whose workspaces resolve it with different peers), all
// sharing CACHE_DIR. Writing `dest` directly let one copy truncate a checksum
// or tarball while another was reading it. The rename is atomic, so a reader
// sees either the previous file or the complete new one.
function download(url, dest) {
  const tmp = `${dest}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`;
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(tmp);
    const fail = (err) => {
      // Close before removing: on Windows an open handle makes the unlink fail
      // with EBUSY, which then replaces the real error with the cleanup's. And
      // `force` covers the case where the file was never created. Rejects only
      // once the temp file is gone, so a failed download leaves nothing behind.
      file.close(() => {
        fs.rmSync(tmp, { force: true });
        reject(err);
      });
    };
    const get = (currentUrl) => {
      const client = currentUrl.startsWith('http://') ? http : https;
      const headers = {};
      if (process.env.GITHUB_TOKEN && currentUrl.includes('github.com')) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      }
      client
        .get(currentUrl, { headers }, (res) => {
          if (res.statusCode === 301 || res.statusCode === 302) {
            res.resume();
            return get(res.headers.location);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return fail(new Error(`HTTP ${res.statusCode} for ${currentUrl}`));
          }
          res.pipe(file);
          file.on('finish', () =>
            file.close((err) => {
              if (err) return fail(err);
              try {
                fs.renameSync(tmp, dest);
                resolve();
              } catch (renameErr) {
                fail(renameErr);
              }
            })
          );
        })
        .on('error', fail);
    };
    get(url);
    file.on('error', fail);
  });
}

// Hashes in-process rather than shelling out to `sha256sum` / `shasum`. Those
// are not on PATH everywhere, and GNU `sha256sum` escapes a filename holding a
// backslash by prefixing its whole output line with one -- so on Windows every
// hash came back as `\<hex>` and no artifact could ever validate. Read in
// chunks: some artifacts are hundreds of megabytes and this runs at install.
function sha256(filePath) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(filePath, 'r');
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

async function isCacheValid(artifact) {
  if (!fs.existsSync(artifact.cacheFile)) return false;
  // Refresh the checksum from the release before trusting the cache. Comparing
  // a cached tarball against a CACHED checksum lets a stale cache validate
  // itself: the cache directory is keyed on the libs version, so a release
  // re-cut at the same version is never picked up -- every artifact reports a
  // cache hit and the old files are reused indefinitely.
  try {
    await download(artifact.checksumUrl, artifact.cacheChecksumFile);
  } catch {
    // Unreachable checksum (offline, rate limited): fall back to the cached
    // one so an already-populated cache still builds without a network.
    if (!fs.existsSync(artifact.cacheChecksumFile)) return false;
  }
  const expectedChecksum = fs.readFileSync(artifact.cacheChecksumFile, 'utf8').trim();
  const actualChecksum = sha256(artifact.cacheFile);
  return expectedChecksum === actualChecksum;
}

// The backend binaries each artifact owns, relative to the extraction dir. Used
// to clear stale copies: nothing else removes them, and `isCacheValid()`
// short-circuits the download, so turning a backend OFF after an install would
// otherwise leave the old binary in place and (on Android) keep shipping it.
const BACKEND_FILES = {
  android: {
    xnnpack: ['executorch/*/libxnnpack_executorch_backend.so'],
    vulkan: ['executorch/*/libvulkan_executorch_backend.so'],
    qnn: ['executorch/*/libqnn_executorch_backend.so'],
  },
  ios: {
    xnnpack: ['XnnpackBackend.xcframework'],
    coreml: ['CoreMLBackend.xcframework'],
    mlx: ['MLXBackend.xcframework', 'libs/executorch/mlx.metallib'],
  },
};

// Removes the binaries of backends the resolved config does not ask for, so a
// config change takes effect without anyone deleting third-party/ by hand.
function pruneDisabledBackends(targets, { backends }) {
  for (const target of targets) {
    const platform = target.startsWith('android') ? 'android' : 'ios';
    const destDir =
      platform === 'android'
        ? path.join(THIRD_PARTY_DIR, 'android', 'libs')
        : path.join(THIRD_PARTY_DIR, 'ios');
    if (!fs.existsSync(destDir)) continue;

    for (const [backend, patterns] of Object.entries(BACKEND_FILES[platform])) {
      if (backends.includes(backend)) continue;
      for (const pattern of patterns) {
        for (const stale of expandPattern(destDir, pattern)) {
          console.log(
            `[react-native-executorch] Removing ${backend} binary (not enabled): ${path.relative(THIRD_PARTY_DIR, stale)}`
          );
          fs.rmSync(stale, { recursive: true, force: true });
        }
      }
    }
  }
}

// Resolves a path that may contain a single `*` segment (the Android ABI dir).
// A dependency-free stand-in for a glob, since this script runs at postinstall
// with nothing but Node's stdlib available.
function expandPattern(root, pattern) {
  const segments = pattern.split('/');
  let candidates = [root];
  for (const segment of segments) {
    const next = [];
    for (const base of candidates) {
      if (segment === '*') {
        if (!fs.existsSync(base)) continue;
        for (const entry of fs.readdirSync(base)) next.push(path.join(base, entry));
      } else {
        next.push(path.join(base, segment));
      }
    }
    candidates = next;
  }
  return candidates.filter((candidate) => fs.existsSync(candidate));
}

function removeAppleDoubleFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    if (entry.name.startsWith('._')) {
      fs.rmSync(entryPath, { recursive: true, force: true });
    } else if (entry.isDirectory()) {
      removeAppleDoubleFiles(entryPath);
    }
  }
}

function extract(tarball, destDir) {
  ensureDir(destDir);
  // `-m` stamps extracted files with the extraction time instead of the mtime
  // recorded in the archive. Without it, headers keep the timestamp they had
  // when the release was cut, so upgrading to a NEWER artifacts release can
  // hand ninja headers that look OLDER than object files from a previous build.
  // Ninja then treats those objects as up to date and never recompiles them,
  // and they get archived and linked against the new libraries -- which shows
  // up as an undefined symbol for whatever API changed between the two
  // releases, far away from the actual cause.
  //
  // No path reaches tar's argv, because GNU tar (Git for Windows' is the one
  // on PATH under Git Bash) mangles Windows paths two ways: `-f C:\Users\...`
  // is the `host:file` form, so it tries to reach a remote host named `C`; and
  // `-C` is unquoted by default, so the `\r` and `\t` in
  // `node_modules\react-native-executorch\third-party` become a carriage
  // return and a tab. The archive arrives on stdin and `cwd` does the chdir.
  const fd = fs.openSync(tarball, 'r');
  let result;
  try {
    result = spawnSync('tar', ['-xzm', '-f', '-'], {
      cwd: destDir,
      stdio: [fd, 'inherit', 'pipe'],
      encoding: 'utf8',
    });
  } finally {
    fs.closeSync(fd);
  }
  if (result.error) {
    throw new Error(
      `Could not run \`tar\` to extract ${tarball}: ${result.error.message}. ` +
        'Install tar (it ships with Windows 10 1803+, Git for Windows and every Unix) and reinstall.'
    );
  }
  if (result.status !== 0) {
    throw new Error(
      `tar exited with ${result.status ?? result.signal} while extracting ${tarball}` +
        `${result.stderr ? `:\n${result.stderr.trim()}` : ''}`
    );
  }
}

// ---- Main ------------------------------------------------------------------

async function main() {
  if (process.env.RNET_SKIP_DOWNLOAD) {
    console.log('[react-native-executorch] Skipping native lib download (RNET_SKIP_DOWNLOAD set)');
    // Still write build config so the native build knows what's enabled
    const config = readUserConfig();
    writeBuildConfig(config);
    return;
  }

  const config = readUserConfig();
  const buildConfig = writeBuildConfig(config);
  console.log(
    `[react-native-executorch] Backends: [${config.backends.join(', ') || '—'}]; Libs: [${config.libs.join(', ') || '—'}]`
  );
  console.log(
    `[react-native-executorch] Build flags: opencv=${buildConfig.enableOpencv}, phonemis=${buildConfig.enablePhonemis}, xnnpack=${buildConfig.enableXnnpack}, coreml=${buildConfig.enableCoreml}, mlx=${buildConfig.enableMlx}, vulkan=${buildConfig.enableVulkan}, qnn=${buildConfig.enableQnn}`
  );

  const targets = detectTargets();
  warnAboutPlatformAsymmetry(config, targets);
  const artifacts = getArtifacts(targets, config);

  ensureDir(CACHE_DIR);

  for (const artifact of artifacts) {
    console.log(`[react-native-executorch] Preparing ${artifact.name}...`);

    if (await isCacheValid(artifact)) {
      console.log(`  ✓ Cache hit, skipping download`);
    } else {
      console.log(`  ↓ Downloading ${artifact.url}`);
      await download(artifact.checksumUrl, artifact.cacheChecksumFile);
      await download(artifact.url, artifact.cacheFile);

      const expectedChecksum = fs.readFileSync(artifact.cacheChecksumFile, 'utf8').trim();
      const actualChecksum = sha256(artifact.cacheFile);
      if (expectedChecksum !== actualChecksum) {
        throw new Error(
          `Checksum mismatch for ${artifact.name}: expected ${expectedChecksum}, got ${actualChecksum}`
        );
      }
      console.log(`  ✓ Downloaded and verified`);
    }

    console.log(`  ↓ Extracting to ${artifact.destDir}`);
    extract(artifact.cacheFile, artifact.destDir);
    console.log(`  ✓ Done`);
  }

  removeAppleDoubleFiles(THIRD_PARTY_DIR);

  // Belt and braces to core no longer carrying backends: this also clears
  // binaries left by an EARLIER install that had the backend enabled.
  pruneDisabledBackends(targets, config);

  console.log('[react-native-executorch] Native libs ready.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[react-native-executorch] Failed to download native libs:', err.message);
    console.error('  You can set RNET_SKIP_DOWNLOAD=1 to skip and provide libs manually.');
    process.exit(1);
  });
}

module.exports = {
  ALL_BACKENDS,
  ALL_LIBS,
  BACKEND_FILES,
  detectTargets,
  getArtifacts,
  FEATURE_MAP,
  findUserConfig,
  readUserConfig,
  pruneDisabledBackends,
  removeAppleDoubleFiles,
  sha256,
  extract,
  download,
};
