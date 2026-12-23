/**
 * Pre-configured registry of hosted on-device AI models.
 *
 * Provides ready-to-use configurations for popular models across computer
 * vision, speech synthesis/recognition, natural language processing, and large
 * language models (LLMs). Each entry includes verified remote `.pte` download
 * URLs, tokenizer/phonemizer files, preprocessing parameters, and label maps.
 *
 * A model that ships several exports lists them under backend-tagged keys and
 * wraps the group in `variants`, which adds the `DEFAULT` alias resolving to
 * the fastest export the current platform can run. Within one backend the
 * first variant declared wins, so keep the group ordered best-first.
 */

import { Platform } from 'react-native';

import { rnexecutorchJsi } from './native/bridge';
import { getRegisteredBackends } from './utils';
import type { ClassifierModel } from './extensions/cv/tasks/classification';
import type { ObjectDetectorModel } from './extensions/cv/tasks/objectDetection';
import type { StyleTransferModel } from './extensions/cv/tasks/styleTransfer';
import type { InpainterModel } from './extensions/cv/tasks/inpainting';
import type { SemanticSegmenterModel } from './extensions/cv/tasks/semanticSegmentation';
import type { KeypointDetectorModel } from './extensions/cv/tasks/keypointDetection';
import type { InstanceSegmenterModel } from './extensions/cv/tasks/instanceSegmentation';
import type { DepthEstimatorModel } from './extensions/cv/tasks/depthEstimation';
import type { ImageEmbedderModel } from './extensions/cv/tasks/imageEmbedding';
import type { SdxsTextToImageModel } from './extensions/cv/tasks/sdxsTextToImage';
import type { TextEmbedderModel } from './extensions/nlp/tasks/textEmbedding';
import type { ColbertEmbedderModel } from './extensions/nlp/tasks/colbertEmbedding';
import type { GemmaEmbedderModel } from './extensions/nlp/tasks/gemmaEmbedding';
import type { D1DecisionModel } from './extensions/nlp/tasks/d1DecisionMaking';
import type { PrivacyFilterModel } from './extensions/nlp/tasks/privacyFilter';
import type { MarianTranslatorModel } from './extensions/nlp/tasks/marianTranslation';
import type { VersorTranslatorModel } from './extensions/nlp/tasks/versorTranslation';
import type { LLMTranslatorModel } from './extensions/llm/tasks/llmTranslation';
import type { FsmnVadModel } from './extensions/speech/tasks/fsmnVoiceActivityDetection';
import type { SupertonicTtsModel } from './extensions/speech/tasks/supertonicTextToSpeech';
import type { KokoroTtsModel } from './extensions/speech/tasks/kokoroTextToSpeech';
import type { ReverbTtsModel } from './extensions/speech/tasks/reverbTextToSpeech';
import type { PhonemizerLanguage } from './extensions/speech/utils/phonemizer';
import {
  type WhisperSttModel,
  WHISPER_LANGUAGES,
} from './extensions/speech/tasks/whisperSpeechToText';
import type { Qwen3AsrSttModel } from './extensions/speech/tasks/qwen3AsrSpeechToText';
import type { CohereTranscribeSttModel } from './extensions/speech/tasks/cohereTranscribeSpeechToText';
import type { PaddleOcrModel } from './extensions/cv/tasks/paddleOcr';
import type { LLMModel } from './extensions/llm/tasks/llmChatSession';
import {
  IMAGENET_NORM,
  IMAGENET1K_LABELS,
  PASCAL_VOC_LABELS,
  COCO_CLASSES,
  COCO_CLASSES_YOLO,
  BLAZEFACE_LANDMARKS,
  FACEMESH_LANDMARKS,
  COCO_LANDMARKS,
  SUPERTONIC_DEFAULT_VOICE_NAMES,
  REVERB_DEFAULT_VOICE_NAMES,
  PRIVACY_FILTER_OPENAI_LABELS,
  PRIVACY_FILTER_NEMOTRON_LABELS,
  EUROLLM_LANGUAGES,
  HY_MT2_LANGUAGES,
  HY_MT2_LANGUAGES_ZH,
  VERSORMT_EU10_LANGUAGES,
  type PrivacyFilterOpenaiLabel,
  type PrivacyFilterNemotronLabel,
  type ImageNet1KLabel,
  type PascalVocLabel,
  type CocoClass,
  type CocoClassYolo,
  type BlazeFaceLandmark,
  type CocoLandmark,
  type SupertonicDefaultVoiceName,
  type ReverbDefaultVoiceName,
} from './constants';

// =============================================================================
// DEFAULT variant resolution
// =============================================================================
// `DEFAULT` is resolved once, when this module is first imported, from the
// platform, the backends the binary was linked with, and the order the
// variants are declared in. A group whose best export does not follow from
// that order pins one per platform — see the second argument of `variants`.

/** Every backend the registry publishes for, spelled as the variant keys spell it. */
const ALL_BACKENDS = ['xnnpack', 'coreml', 'mlx', 'vulkan', 'qnn'] as const;

/** The backend prefix a variant key starts with. */
type BackendTag = (typeof ALL_BACKENDS)[number];

/** The platforms the registry resolves defaults for. */
type TargetPlatform = 'ios' | 'android';

const PLATFORM: TargetPlatform = Platform.OS === 'ios' ? 'ios' : 'android';

// Accelerators lead and XNNPACK trails: a model is only exported to Core ML,
// MLX or Vulkan once it has been shown to run better there, and XNNPACK is the
// one backend nearly every model exports to. Core ML sits above MLX only to
// make the order deterministic; every group publishing both pins its winner
// explicitly. QNN leads on Android: it runs on the Hexagon NPU, and a model
// only gets a QNN export once it beats the GPU there.
//
// The iOS simulator links the Core ML backend but cannot run it: no Neural
// Engine, and MPSGraph refuses the compiled models. MLX only ever ships a
// device slice, so it has nothing to run there either.
const BACKEND_ORDER: Record<TargetPlatform, readonly BackendTag[]> = {
  ios: rnexecutorchJsi.isEmulator === true ? ['xnnpack'] : ['coreml', 'mlx', 'xnnpack'],
  android: ['qnn', 'vulkan', 'xnnpack'],
};

/**
 * The Hexagon version (`v69` … `v81`) this device's QNN models are compiled
 * for, or `undefined` when it cannot run them. A QNN `.pte` targets a single
 * Hexagon version, so QNN variants are published once per version and resolve
 * to this device's file.
 */
const QNN_HTP_ARCH: string | undefined = rnexecutorchJsi.qnnHtpArch;

/**
 * The backends this platform may default to, best first.
 * @returns This platform's order, less every backend the binary was not linked
 * with — or the order untouched when the native runtime cannot be asked, so
 * that a missing answer widens the choice rather than emptying it.
 */
function getCandidateBackends(): readonly BackendTag[] {
  let registered: readonly string[] = [];
  try {
    registered = getRegisteredBackends();
  } catch {
    registered = [];
  }
  if (registered.length === 0) return BACKEND_ORDER[PLATFORM];

  const names = registered.map((name) => name.toLowerCase());
  return BACKEND_ORDER[PLATFORM].filter(
    (tag) =>
      names.some((name) => name.startsWith(tag)) &&
      // A linked QNN backend is not enough: the SoC also has to be one the
      // published files target, with its Hexagon skel reachable.
      (tag !== 'qnn' || QNN_HTP_ARCH !== undefined)
  );
}

const CANDIDATE_BACKENDS = getCandidateBackends();

/**
 * Picks the variant key this platform should default to.
 * @param keys The group's variant keys, in declaration order.
 * @param pin The key pinned for this platform, if any, or keys best-first.
 * @returns The chosen key.
 */
function pickVariant(keys: readonly string[], pin?: string | readonly string[]): string {
  const backendOf = (key: string) => key.toLowerCase().split('_')[0] as BackendTag;
  // A key may name a second backend the file also needs (`MLX_COREML_INT4`
  // runs its audio tower on Core ML); every one of them has to be linked.
  const isLinked = (key: string) =>
    key
      .toLowerCase()
      .split('_')
      .filter((part): part is BackendTag => (ALL_BACKENDS as readonly string[]).includes(part))
      .every((tag) => CANDIDATE_BACKENDS.includes(tag));

  const pins: readonly string[] = pin === undefined ? [] : typeof pin === 'string' ? [pin] : pin;
  const pinnedMatch = pins.find((key) => keys.includes(key) && isLinked(key));
  if (pinnedMatch !== undefined) return pinnedMatch;

  for (const tag of CANDIDATE_BACKENDS) {
    const match = keys.find((key) => backendOf(key) === tag && isLinked(key));
    if (match !== undefined) return match;
  }

  // No preferred backend is both published for this model and linked into the
  // build — an app that opted out of the backends its models need. Hand back
  // the first variant so the registry still names a model and the failure
  // surfaces at load, where the error says which backend is missing.
  return keys[0]!;
}

/**
 * Adds a platform-resolved `DEFAULT` to a group of backend variants.
 *
 * Declare the variants best-first within each backend: with several exports
 * from the same backend, the earliest one wins.
 * @typeParam V The variant map.
 * @param map The group's variants, keyed by backend and precision.
 * @param pinned Variant keys to prefer on a given platform, for groups whose
 * best export does not follow from the declaration order. A list is tried in
 * order. Ignored when no pinned variant's backend is linked into the build.
 * @returns The variants, plus the `DEFAULT` alias for this platform.
 */
function variants<V extends Record<string, object>>(
  map: V,
  pinned?: Partial<
    Record<TargetPlatform, Extract<keyof V, string> | readonly Extract<keyof V, string>[]>
  >
): V & { readonly DEFAULT: V[keyof V] } {
  const key = pickVariant(Object.keys(map), pinned?.[PLATFORM]);
  return { ...map, DEFAULT: map[key] as V[keyof V] };
}

/**
 * Adds a `DEFAULT` to a group of sub-groups — a model family split by scale or
 * input size — mirroring the `DEFAULT` of the first sub-group declared, which
 * resolved itself per platform.
 * @typeParam V The sub-group map.
 * @param map The family's sub-groups, most representative first.
 * @returns The sub-groups, plus the inherited `DEFAULT`.
 */
function family<V extends Record<string, { readonly DEFAULT: unknown }>>(
  map: V
): V & { readonly DEFAULT: V[keyof V]['DEFAULT'] } {
  const first = Object.keys(map)[0]!;
  return { ...map, DEFAULT: map[first]!.DEFAULT as V[keyof V]['DEFAULT'] };
}

const BASE_URL = 'https://huggingface.co/software-mansion';
const VERSION_TAG = 'resolve/v1.0.0';
const NEXT_VERSION_TAG = 'resolve/v1.1.0-dev';
// LFM3, Gemma 4 E2B omni and Reverb resolve through v0.11.1: their HF v1.0.0 tag
// still holds the ExecuTorch 1.4.1 exports that apps on RNE 0.11 link to.
// They move to the 1.1.0 tag with every other model (#1682).
const PREVIOUS_VERSION_TAG = 'resolve/v0.11.1';

// =============================================================================
// Classification
// =============================================================================
const EFFICIENTNET_V2_S_OPTS = {
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  labels: IMAGENET1K_LABELS,
};
const EFFICIENTNET_V2_S_XNNPACK_INT8: ClassifierModel<ImageNet1KLabel> = {
  modelPath: `${BASE_URL}/EfficientNetV2-S-ExecuTorch/${VERSION_TAG}/xnnpack/efficientnet_v2_s_xnnpack_int8.pte`,
  modelOpts: EFFICIENTNET_V2_S_OPTS,
};
const EFFICIENTNET_V2_S_COREML_FP16: ClassifierModel<ImageNet1KLabel> = {
  modelPath: `${BASE_URL}/EfficientNetV2-S-ExecuTorch/${VERSION_TAG}/coreml/efficientnet_v2_s_coreml_fp16.pte`,
  modelOpts: EFFICIENTNET_V2_S_OPTS,
};
// Resolves to this device's Hexagon version; off Snapdragon the v81 file stands
// in, and DEFAULT never picks it there.
const EFFICIENTNET_V2_S_QNN_A16W8: ClassifierModel<ImageNet1KLabel> = {
  modelPath: `${BASE_URL}/EfficientNetV2-S-ExecuTorch/${VERSION_TAG}/qnn/efficientnet_v2_s_qnn_a16w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: EFFICIENTNET_V2_S_OPTS,
};
const EFFICIENTNET_V2_S_QNN_A8W8: ClassifierModel<ImageNet1KLabel> = {
  modelPath: `${BASE_URL}/EfficientNetV2-S-ExecuTorch/${VERSION_TAG}/qnn/efficientnet_v2_s_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: EFFICIENTNET_V2_S_OPTS,
};

// =============================================================================
// Style Transfer
// =============================================================================
const STYLE_TRANSFER_OPTS = {
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  outNormalizeOpts: { alpha: 255.0, beta: 0.0 },
  outInterpolation: 'lanczos' as const,
};
const STYLE_TRANSFER_CANDY_XNNPACK_INT8: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Candy-ExecuTorch/${VERSION_TAG}/xnnpack/style_transfer_candy_xnnpack_int8.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_CANDY_COREML_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Candy-ExecuTorch/${VERSION_TAG}/coreml/style_transfer_candy_coreml_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_CANDY_VULKAN_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Candy-ExecuTorch/${VERSION_TAG}/vulkan/style_transfer_candy_vulkan_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_MOSAIC_XNNPACK_INT8: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Mosaic-ExecuTorch/${VERSION_TAG}/xnnpack/style_transfer_mosaic_xnnpack_int8.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_MOSAIC_COREML_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Mosaic-ExecuTorch/${VERSION_TAG}/coreml/style_transfer_mosaic_coreml_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_MOSAIC_VULKAN_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Mosaic-ExecuTorch/${VERSION_TAG}/vulkan/style_transfer_mosaic_vulkan_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_RAIN_PRINCESS_XNNPACK_INT8: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Rain-Princess-ExecuTorch/${VERSION_TAG}/xnnpack/style_transfer_rain_princess_xnnpack_int8.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_RAIN_PRINCESS_COREML_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Rain-Princess-ExecuTorch/${VERSION_TAG}/coreml/style_transfer_rain_princess_coreml_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_RAIN_PRINCESS_VULKAN_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Rain-Princess-ExecuTorch/${VERSION_TAG}/vulkan/style_transfer_rain_princess_vulkan_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_UDNIE_XNNPACK_INT8: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Udnie-ExecuTorch/${VERSION_TAG}/xnnpack/style_transfer_udnie_xnnpack_int8.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_UDNIE_COREML_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Udnie-ExecuTorch/${VERSION_TAG}/coreml/style_transfer_udnie_coreml_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};
const STYLE_TRANSFER_UDNIE_VULKAN_FP16: StyleTransferModel = {
  modelPath: `${BASE_URL}/Fast-Neural-Style-Transfer-Udnie-ExecuTorch/${VERSION_TAG}/vulkan/style_transfer_udnie_vulkan_fp16.pte`,
  modelOpts: STYLE_TRANSFER_OPTS,
};

// =============================================================================
// Depth Estimation
// =============================================================================

const DEPTH_ANYTHING_OPTS = {
  resizeMode: 'stretch' as const,
  interpolation: 'cubic' as const,
  normalizeOpts: IMAGENET_NORM,
  outInterpolation: 'linear' as const,
};
const DEPTH_ANYTHING_V2_SMALL_XNNPACK_INT8: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-V2-ExecuTorch/${VERSION_TAG}/small/xnnpack/depth_anything_v2_small_xnnpack_int8.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V2_SMALL_XNNPACK_FP32: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-V2-ExecuTorch/${VERSION_TAG}/small/xnnpack/depth_anything_v2_small_xnnpack_fp32.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V2_SMALL_COREML_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-V2-ExecuTorch/${VERSION_TAG}/small/coreml/depth_anything_v2_small_coreml_fp16.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V2_SMALL_VULKAN_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-V2-ExecuTorch/${VERSION_TAG}/small/vulkan/depth_anything_v2_small_vulkan_fp16.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V2_SMALL_QNN_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-V2-ExecuTorch/${VERSION_TAG}/small/qnn/depth_anything_v2_small_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};

const DEPTH_ANYTHING_V3_SMALL_XNNPACK_INT8: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-3-Small-ExecuTorch/${VERSION_TAG}/small/xnnpack/depth_anything_v3_small_xnnpack_int8.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V3_SMALL_XNNPACK_FP32: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-3-Small-ExecuTorch/${VERSION_TAG}/small/xnnpack/depth_anything_v3_small_xnnpack_fp32.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V3_SMALL_COREML_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-3-Small-ExecuTorch/${VERSION_TAG}/small/coreml/depth_anything_v3_small_coreml_fp16.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V3_SMALL_VULKAN_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-3-Small-ExecuTorch/${VERSION_TAG}/small/vulkan/depth_anything_v3_small_vulkan_fp16.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};
const DEPTH_ANYTHING_V3_SMALL_QNN_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/Depth-Anything-3-Small-ExecuTorch/${VERSION_TAG}/small/qnn/depth_anything_v3_small_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: DEPTH_ANYTHING_OPTS,
};

const ZIPDEPTH_OPTS = {
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  // ZipDepth applies ImageNet normalization inside the model.
  normalizeOpts: { alpha: 1 / 255, beta: 0 },
  outInterpolation: 'linear' as const,
};
const ZIPDEPTH_BASE_XNNPACK_FP32: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/ZipDepth-ExecuTorch/${VERSION_TAG}/base/xnnpack/zipdepth_base_384_xnnpack_fp32.pte`,
  modelOpts: ZIPDEPTH_OPTS,
};
const ZIPDEPTH_BASE_COREML_FP32: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/ZipDepth-ExecuTorch/${VERSION_TAG}/base/coreml/zipdepth_base_384_coreml_fp32.pte`,
  modelOpts: ZIPDEPTH_OPTS,
};
const ZIPDEPTH_BASE_VULKAN_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/ZipDepth-ExecuTorch/${VERSION_TAG}/base/vulkan/zipdepth_base_384_vulkan_fp16.pte`,
  modelOpts: ZIPDEPTH_OPTS,
};
const ZIPDEPTH_BASE_QNN_FP16: DepthEstimatorModel = {
  modelPath: `${BASE_URL}/ZipDepth-ExecuTorch/${VERSION_TAG}/base/qnn/zipdepth_base_384_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: ZIPDEPTH_OPTS,
};

// =============================================================================
// Inpainting
// =============================================================================
// MI-GAN takes the image in [0, 1] and a 1 = known / 0 = hole mask and folds
// its own normalization into the graph. Upstream's reference pipeline erodes
// the hole by 1 px and feathers the seam with a 5-tap Gaussian, but it blends
// at the model's resolution; here the fill is upsampled to the photo and
// blended there, so its edge is already soft, the erosion would only drop
// strokes thinner than 3 px and a feather that runs inward only would leave a
// 1 px stroke 60% original. The mask is therefore applied as is.
const MIGAN_OPTS = {
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  outNormalizeOpts: { alpha: 255.0, beta: 0.0 },
  outInterpolation: 'linear' as const,
  blendOpts: { shrink: 0, feather: 0 },
};
const MIGAN_512_XNNPACK_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/xnnpack/512/migan_512_xnnpack_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_512_COREML_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/coreml/512/migan_512_coreml_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_512_VULKAN_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/vulkan/512/migan_512_vulkan_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_256_XNNPACK_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/xnnpack/256/migan_256_xnnpack_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_256_COREML_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/coreml/256/migan_256_coreml_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_256_VULKAN_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/vulkan/256/migan_256_vulkan_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_FACES_256_XNNPACK_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/xnnpack/faces_256/migan_faces_256_xnnpack_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_FACES_256_COREML_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/coreml/faces_256/migan_faces_256_coreml_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};
const MIGAN_FACES_256_VULKAN_FP16: InpainterModel = {
  modelPath: `${BASE_URL}/MI-GAN-ExecuTorch/${VERSION_TAG}/vulkan/faces_256/migan_faces_256_vulkan_fp16.pte`,
  modelOpts: MIGAN_OPTS,
};

// =============================================================================
// Semantic Segmentation
// =============================================================================
const SELFIE_SEGMENTATION_XNNPACK_FP32: SemanticSegmenterModel<'background' | 'person'> = {
  modelPath: `${BASE_URL}/MediaPipe-Selfie-Segmentation-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/selfie_segmentation_xnnpack_fp32.pte`,
  modelOpts: {
    labels: ['background', 'person'] as const,
    resizeMode: 'stretch',
    interpolation: 'linear',
    normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
    outInterpolation: 'lanczos',
    binaryOutput: 'probabilities',
  },
};
const SELFIE_SEGMENTATION_COREML_FP16: SemanticSegmenterModel<'background' | 'person'> = {
  modelPath: `${BASE_URL}/MediaPipe-Selfie-Segmentation-ExecuTorch/${VERSION_TAG}/coreml/selfie_segmentation_coreml_fp16.pte`,
  modelOpts: SELFIE_SEGMENTATION_XNNPACK_FP32.modelOpts,
};
const SELFIE_SEGMENTATION_LANDSCAPE_XNNPACK_FP32: SemanticSegmenterModel<'background' | 'person'> =
  {
    modelPath: `${BASE_URL}/MediaPipe-Selfie-Segmentation-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/selfie_segmentation_landscape_xnnpack_fp32.pte`,
    modelOpts: SELFIE_SEGMENTATION_XNNPACK_FP32.modelOpts,
  };
const SELFIE_SEGMENTATION_LANDSCAPE_COREML_FP16: SemanticSegmenterModel<'background' | 'person'> = {
  modelPath: `${BASE_URL}/MediaPipe-Selfie-Segmentation-ExecuTorch/${VERSION_TAG}/coreml/selfie_segmentation_landscape_coreml_fp16.pte`,
  modelOpts: SELFIE_SEGMENTATION_XNNPACK_FP32.modelOpts,
};

const U2NETP_OPTS = {
  labels: ['background', 'foreground'] as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255, beta: 0 },
  outInterpolation: 'linear' as const,
};
const U2NETP_XNNPACK_FP32: SemanticSegmenterModel<'background' | 'foreground'> = {
  modelPath: `${BASE_URL}/U2NetP-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/u2netp_xnnpack_fp32.pte`,
  modelOpts: U2NETP_OPTS,
};
const U2NETP_XNNPACK_INT8: SemanticSegmenterModel<'background' | 'foreground'> = {
  modelPath: `${BASE_URL}/U2NetP-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/u2netp_xnnpack_int8.pte`,
  modelOpts: U2NETP_OPTS,
};
const U2NETP_VULKAN_FP16: SemanticSegmenterModel<'background' | 'foreground'> = {
  modelPath: `${BASE_URL}/U2NetP-ExecuTorch/${VERSION_TAG}/vulkan/u2netp_vulkan_fp16.pte`,
  modelOpts: U2NETP_OPTS,
};
const U2NETP_COREML_FP16: SemanticSegmenterModel<'background' | 'foreground'> = {
  modelPath: `${BASE_URL}/U2NetP-ExecuTorch/${VERSION_TAG}/coreml/u2netp_coreml_fp16.pte`,
  modelOpts: U2NETP_OPTS,
};
const U2NETP_COREML_FP32: SemanticSegmenterModel<'background' | 'foreground'> = {
  modelPath: `${BASE_URL}/U2NetP-ExecuTorch/${VERSION_TAG}/coreml/u2netp_coreml_fp32.pte`,
  modelOpts: U2NETP_OPTS,
};

const LRASPP_MOBILENET_V3_LARGE_OPTS = {
  labels: PASCAL_VOC_LABELS,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  outInterpolation: 'lanczos' as const,
  normalizeOpts: IMAGENET_NORM,
};
const LRASPP_MOBILENET_V3_LARGE_XNNPACK_INT8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/LRASPP-MobileNetV3-Large-ExecuTorch/${VERSION_TAG}/xnnpack/lraspp_mobilenet_v3_large_xnnpack_int8.pte`,
  modelOpts: LRASPP_MOBILENET_V3_LARGE_OPTS,
};
const LRASPP_MOBILENET_V3_LARGE_COREML_FP16: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/LRASPP-MobileNetV3-Large-ExecuTorch/${VERSION_TAG}/coreml/lraspp_mobilenet_v3_large_coreml_fp16.pte`,
  modelOpts: LRASPP_MOBILENET_V3_LARGE_OPTS,
};
// Same Hexagon-version resolution and index-map output as the DeepLabV3 QNN
// variants.
const LRASPP_MOBILENET_V3_LARGE_QNN_A8W8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/LRASPP-MobileNetV3-Large-ExecuTorch/${VERSION_TAG}/qnn/lraspp_mobilenet_v3_large_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: LRASPP_MOBILENET_V3_LARGE_OPTS,
};

const DEEPLAB_V3_OPTS = {
  labels: PASCAL_VOC_LABELS,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  outInterpolation: 'lanczos' as const,
  normalizeOpts: IMAGENET_NORM,
};
const DEEPLAB_V3_RESNET50_XNNPACK_INT8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/deeplab_v3_resnet50_xnnpack_int8.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
const DEEPLAB_V3_RESNET50_COREML_FP16: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${VERSION_TAG}/coreml/deeplab_v3_resnet50_coreml_fp16.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
// Same Hexagon-version resolution and index-map output as the MobileNetV3 QNN
// variant below.
const DEEPLAB_V3_RESNET50_QNN_A8W8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${VERSION_TAG}/qnn/deeplab_v3_resnet50_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
const DEEPLAB_V3_RESNET101_QNN_A8W8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${VERSION_TAG}/qnn/deeplab_v3_resnet101_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
const DEEPLAB_V3_RESNET101_XNNPACK_INT8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/deeplab_v3_resnet101_xnnpack_int8.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
const DEEPLAB_V3_RESNET101_COREML_FP16: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${VERSION_TAG}/coreml/deeplab_v3_resnet101_coreml_fp16.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
const DEEPLAB_V3_MOBILENET_V3_LARGE_XNNPACK_INT8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/deeplab_v3_mobilenet_v3_large_xnnpack_int8.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
const DEEPLAB_V3_MOBILENET_V3_LARGE_COREML_FP16: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${VERSION_TAG}/coreml/deeplab_v3_mobilenet_v3_large_coreml_fp16.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};
// Resolves to this device's Hexagon version; off Snapdragon the v81 file stands
// in, and DEFAULT never picks it there. Returns a class index per pixel rather
// than 21 logit planes, which the segmenter reads as its index-map variant.
const DEEPLAB_V3_MOBILENET_V3_LARGE_QNN_A8W8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/DeepLabV3-ExecuTorch/${VERSION_TAG}/qnn/deeplab_v3_mobilenet_v3_large_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: DEEPLAB_V3_OPTS,
};

const FCN_OPTS = {
  labels: PASCAL_VOC_LABELS,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  outInterpolation: 'lanczos' as const,
  normalizeOpts: IMAGENET_NORM,
};
const FCN_RESNET50_XNNPACK_INT8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/FCN-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/fcn_resnet50_xnnpack_int8.pte`,
  modelOpts: FCN_OPTS,
};
const FCN_RESNET50_COREML_FP16: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/FCN-ExecuTorch/${VERSION_TAG}/coreml/fcn_resnet50_coreml_fp16.pte`,
  modelOpts: FCN_OPTS,
};
const FCN_RESNET101_XNNPACK_INT8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/FCN-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/fcn_resnet101_xnnpack_int8.pte`,
  modelOpts: FCN_OPTS,
};
const FCN_RESNET101_COREML_FP16: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/FCN-ExecuTorch/${VERSION_TAG}/coreml/fcn_resnet101_coreml_fp16.pte`,
  modelOpts: FCN_OPTS,
};
// Same Hexagon-version resolution and index-map output as the DeepLabV3 QNN
// variants.
const FCN_RESNET50_QNN_A8W8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/FCN-ExecuTorch/${VERSION_TAG}/qnn/fcn_resnet50_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: FCN_OPTS,
};
const FCN_RESNET101_QNN_A8W8: SemanticSegmenterModel<PascalVocLabel> = {
  modelPath: `${BASE_URL}/FCN-ExecuTorch/${VERSION_TAG}/qnn/fcn_resnet101_qnn_a8w8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: FCN_OPTS,
};

// =============================================================================
// Object Detection
// =============================================================================
const SSDLITE320_MOBILENET_V3_LARGE_OPTS = {
  labels: COCO_CLASSES,
  boxFormat: 'xyxy' as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  defaultConfidenceThreshold: 0.5,
  defaultIouThreshold: 0.55,
};
const SSDLITE320_MOBILENET_V3_LARGE_XNNPACK_FP32: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/SSDlite320-MobileNetV3-Large-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/ssdlite320_mobilenet_v3_large_xnnpack_fp32.pte`,
  modelOpts: SSDLITE320_MOBILENET_V3_LARGE_OPTS,
};
const SSDLITE320_MOBILENET_V3_LARGE_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/SSDlite320-MobileNetV3-Large-ExecuTorch/${VERSION_TAG}/coreml/ssdlite320_mobilenet_v3_large_coreml_fp16.pte`,
  modelOpts: SSDLITE320_MOBILENET_V3_LARGE_OPTS,
};
const SSDLITE320_MOBILENET_V3_LARGE_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/SSDlite320-MobileNetV3-Large-ExecuTorch/${VERSION_TAG}/qnn/ssdlite320_mobilenet_v3_large_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: SSDLITE320_MOBILENET_V3_LARGE_OPTS,
};

const RFDETR_NANO_DETECTOR_OPTS = {
  labels: COCO_CLASSES,
  boxFormat: 'xyxy' as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: IMAGENET_NORM,
  defaultConfidenceThreshold: 0.5,
  defaultIouThreshold: 0.55,
};
const RFDETR_NANO_DETECTOR_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-nano-ExecuTorch/${VERSION_TAG}/xnnpack/rfdetr_nano_xnnpack_int8.pte`,
  modelOpts: RFDETR_NANO_DETECTOR_OPTS,
};
const RFDETR_NANO_DETECTOR_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-nano-ExecuTorch/${VERSION_TAG}/coreml/rfdetr_nano_coreml_fp16.pte`,
  modelOpts: RFDETR_NANO_DETECTOR_OPTS,
};
const RFDETR_NANO_DETECTOR_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-nano-ExecuTorch/${VERSION_TAG}/vulkan/rfdetr_nano_vulkan_fp16.pte`,
  modelOpts: RFDETR_NANO_DETECTOR_OPTS,
};
const RFDETR_NANO_DETECTOR_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-nano-ExecuTorch/${VERSION_TAG}/qnn/rfdetr_nano_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: RFDETR_NANO_DETECTOR_OPTS,
};

const YOLO26_DETECTOR_OPTS = {
  labels: COCO_CLASSES_YOLO,
  boxFormat: 'xyxy' as const,
  resizeMode: 'letterbox' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  defaultConfidenceThreshold: 0.25,
  defaultIouThreshold: 0.7,
};

const YOLO26_NANO_384_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/xnnpack/yolo26n_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_384_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/coreml/yolo26n_384_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_384_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/vulkan/yolo26n_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_512_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/xnnpack/yolo26n_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_384_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/qnn/yolo26n_384_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_512_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/coreml/yolo26n_512_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_512_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/vulkan/yolo26n_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_640_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/xnnpack/yolo26n_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_512_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/qnn/yolo26n_512_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_640_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/coreml/yolo26n_640_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_640_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/vulkan/yolo26n_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_NANO_640_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/n/qnn/yolo26n_640_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};

const YOLO26_SMALL_384_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/xnnpack/yolo26s_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_384_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/coreml/yolo26s_384_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_384_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/vulkan/yolo26s_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_512_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/xnnpack/yolo26s_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_384_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/qnn/yolo26s_384_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_512_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/coreml/yolo26s_512_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_512_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/vulkan/yolo26s_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_640_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/xnnpack/yolo26s_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_512_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/qnn/yolo26s_512_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_640_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/coreml/yolo26s_640_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_640_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/vulkan/yolo26s_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_SMALL_640_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/s/qnn/yolo26s_640_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};

const YOLO26_MEDIUM_384_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/xnnpack/yolo26m_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_384_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/coreml/yolo26m_384_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_384_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/vulkan/yolo26m_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_512_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/xnnpack/yolo26m_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_384_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/qnn/yolo26m_384_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_512_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/coreml/yolo26m_512_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_512_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/vulkan/yolo26m_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_640_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/xnnpack/yolo26m_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_512_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/qnn/yolo26m_512_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_640_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/coreml/yolo26m_640_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_640_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/vulkan/yolo26m_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_MEDIUM_640_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/m/qnn/yolo26m_640_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};

const YOLO26_LARGE_384_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/xnnpack/yolo26l_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_384_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/coreml/yolo26l_384_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_384_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/vulkan/yolo26l_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_512_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/xnnpack/yolo26l_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_384_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/qnn/yolo26l_384_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_512_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/coreml/yolo26l_512_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_512_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/vulkan/yolo26l_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_640_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/xnnpack/yolo26l_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_512_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/qnn/yolo26l_512_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_640_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/coreml/yolo26l_640_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_640_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/vulkan/yolo26l_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_LARGE_640_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/l/qnn/yolo26l_640_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};

const YOLO26_XLARGE_384_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/xnnpack/yolo26x_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_384_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/coreml/yolo26x_384_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_384_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/vulkan/yolo26x_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_512_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/xnnpack/yolo26x_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_384_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/qnn/yolo26x_384_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_512_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/coreml/yolo26x_512_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_512_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/vulkan/yolo26x_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_640_XNNPACK_INT8: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/xnnpack/yolo26x_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_512_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/qnn/yolo26x_512_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_640_COREML_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/coreml/yolo26x_640_coreml_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_640_VULKAN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/vulkan/yolo26x_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};
const YOLO26_XLARGE_640_QNN_FP16: ObjectDetectorModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-ExecuTorch/${VERSION_TAG}/x/qnn/yolo26x_640_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  modelOpts: YOLO26_DETECTOR_OPTS,
};

// =============================================================================
// Keypoint Detection
// =============================================================================
const BLAZEFACE_XNNPACK_FP32: KeypointDetectorModel<'xyxy', BlazeFaceLandmark> = {
  modelPath: `${BASE_URL}/BlazeFace-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/blazeface_xnnpack_fp32.pte`,
  modelOpts: {
    boxFormat: 'xyxy',
    resizeMode: 'letterbox',
    interpolation: 'linear',
    normalizeOpts: { alpha: 1 / 127.5, beta: -1.0 },
    defaultIouThreshold: 0.3,
    defaultConfidenceThreshold: 0.75,
    landmarks: BLAZEFACE_LANDMARKS,
  },
};
const BLAZEFACE_VULKAN_FP16: KeypointDetectorModel<'xyxy', BlazeFaceLandmark> = {
  modelPath: `${BASE_URL}/BlazeFace-ExecuTorch/${VERSION_TAG}/vulkan/blazeface_vulkan_fp16.pte`,
  modelOpts: BLAZEFACE_XNNPACK_FP32.modelOpts,
};

const BLAZEFACE_SHORT_XNNPACK_FP32: KeypointDetectorModel<'xyxy', BlazeFaceLandmark> = {
  modelPath: `${BASE_URL}/BlazeFace-Short-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/blazeface_short_xnnpack_fp32.pte`,
  modelOpts: { ...BLAZEFACE_XNNPACK_FP32.modelOpts, defaultConfidenceThreshold: 0.5 },
};

const YOLO26_POSE_OPTS = {
  boxFormat: 'xyxy' as const,
  resizeMode: 'letterbox' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  defaultIouThreshold: 0.7,
  defaultConfidenceThreshold: 0.25,
  landmarks: COCO_LANDMARKS,
};
const YOLO26_POSE_384_XNNPACK_INT8: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/yolo26n_pose_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_384_COREML_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${VERSION_TAG}/coreml/yolo26n_pose_384_coreml_fp16.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_384_VULKAN_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${VERSION_TAG}/384/vulkan/yolo26n_pose_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_512_XNNPACK_INT8: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/yolo26n_pose_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_512_COREML_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${VERSION_TAG}/coreml/yolo26n_pose_512_coreml_fp16.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_512_VULKAN_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${VERSION_TAG}/512/vulkan/yolo26n_pose_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_640_XNNPACK_INT8: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/yolo26n_pose_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_640_COREML_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${VERSION_TAG}/coreml/yolo26n_pose_640_coreml_fp16.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};
const YOLO26_POSE_640_VULKAN_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/YOLO26-pose-ExecuTorch/${VERSION_TAG}/640/vulkan/yolo26n_pose_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_POSE_OPTS,
};

const RFDETR_KEYPOINT_OPTS = {
  boxFormat: 'xyxy' as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: IMAGENET_NORM,
  defaultIouThreshold: 0.55,
  defaultConfidenceThreshold: 0.5,
  landmarks: COCO_LANDMARKS,
};
const RFDETR_KEYPOINT_XNNPACK_INT8: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/rf-detr-keypoint-ExecuTorch/${VERSION_TAG}/xnnpack/rfdetr_keypoint_preview_xnnpack_int8.pte`,
  modelOpts: RFDETR_KEYPOINT_OPTS,
};
const RFDETR_KEYPOINT_COREML_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/rf-detr-keypoint-ExecuTorch/${VERSION_TAG}/coreml/rfdetr_keypoint_preview_coreml_fp16.pte`,
  modelOpts: RFDETR_KEYPOINT_OPTS,
};
const RFDETR_KEYPOINT_VULKAN_FP16: KeypointDetectorModel<'xyxy', CocoLandmark> = {
  modelPath: `${BASE_URL}/rf-detr-keypoint-ExecuTorch/${VERSION_TAG}/vulkan/rfdetr_keypoint_preview_vulkan_fp16.pte`,
  modelOpts: RFDETR_KEYPOINT_OPTS,
};

const FACEMESH_OPTS = {
  boxFormat: 'xyxy' as const,
  resizeMode: 'letterbox' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 127.5, beta: -1.0 },
  // One face in, one mesh out: there is nothing for NMS to suppress, so the IoU
  // threshold only ever compares the single candidate with itself.
  defaultIouThreshold: 1.0,
  defaultConfidenceThreshold: 0.5,
  landmarks: FACEMESH_LANDMARKS,
};
const FACEMESH_XNNPACK_FP32: KeypointDetectorModel<'xyxy', number> = {
  modelPath: `${BASE_URL}/FaceMesh-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/facemesh_xnnpack_fp32.pte`,
  modelOpts: FACEMESH_OPTS,
};
const FACEMESH_COREML_FP16: KeypointDetectorModel<'xyxy', number> = {
  modelPath: `${BASE_URL}/FaceMesh-ExecuTorch/${VERSION_TAG}/coreml/facemesh_coreml_fp16.pte`,
  modelOpts: FACEMESH_OPTS,
};

// =============================================================================
// Instance Segmentation
// =============================================================================
const FASTSAM_OPTS = {
  labels: ['object'] as const,
  boxFormat: 'xyxy' as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  defaultConfidenceThreshold: 0.5,
  defaultIouThreshold: 0.9,
  defaultMaskThreshold: 0.5,
};
const FASTSAM_S_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', 'object'> = {
  modelPath: `${BASE_URL}/FastSAM-ExecuTorch/${VERSION_TAG}/s/xnnpack/fast_sam_s_xnnpack_int8.pte`,
  modelOpts: FASTSAM_OPTS,
};
const FASTSAM_S_COREML_FP16: InstanceSegmenterModel<'xyxy', 'object'> = {
  modelPath: `${BASE_URL}/FastSAM-ExecuTorch/${VERSION_TAG}/s/coreml/fast_sam_s_coreml_fp16.pte`,
  modelOpts: FASTSAM_OPTS,
};
const FASTSAM_S_VULKAN_FP16: InstanceSegmenterModel<'xyxy', 'object'> = {
  modelPath: `${BASE_URL}/FastSAM-ExecuTorch/${VERSION_TAG}/s/vulkan/fast_sam_s_vulkan_fp16.pte`,
  modelOpts: FASTSAM_OPTS,
};
const FASTSAM_X_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', 'object'> = {
  modelPath: `${BASE_URL}/FastSAM-ExecuTorch/${VERSION_TAG}/x/xnnpack/fast_sam_x_xnnpack_int8.pte`,
  modelOpts: FASTSAM_OPTS,
};
const FASTSAM_X_COREML_FP16: InstanceSegmenterModel<'xyxy', 'object'> = {
  modelPath: `${BASE_URL}/FastSAM-ExecuTorch/${VERSION_TAG}/x/coreml/fast_sam_x_coreml_fp16.pte`,
  modelOpts: FASTSAM_OPTS,
};
const FASTSAM_X_VULKAN_FP16: InstanceSegmenterModel<'xyxy', 'object'> = {
  modelPath: `${BASE_URL}/FastSAM-ExecuTorch/${VERSION_TAG}/x/vulkan/fast_sam_x_vulkan_fp16.pte`,
  modelOpts: FASTSAM_OPTS,
};

const RFDETR_NANO_SEG_OPTS = {
  labels: COCO_CLASSES,
  boxFormat: 'xyxy' as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: IMAGENET_NORM,
  defaultConfidenceThreshold: 0.5,
  defaultIouThreshold: 0.55,
  defaultMaskThreshold: 0.5,
};
const RFDETR_NANO_SEG_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-seg-nano-ExecuTorch/${VERSION_TAG}/coreml/rfdetr_nano_coreml_fp16.pte`,
  modelOpts: RFDETR_NANO_SEG_OPTS,
};
const RFDETR_NANO_SEG_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-seg-nano-ExecuTorch/${VERSION_TAG}/xnnpack/rfdetr_nano_xnnpack_int8.pte`,
  modelOpts: RFDETR_NANO_SEG_OPTS,
};
const RFDETR_NANO_SEG_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClass> = {
  modelPath: `${BASE_URL}/rf-detr-seg-nano-ExecuTorch/${VERSION_TAG}/vulkan/rfdetr_nano_vulkan_fp16.pte`,
  modelOpts: RFDETR_NANO_SEG_OPTS,
};

const YOLO26_SEG_OPTS = {
  labels: COCO_CLASSES_YOLO,
  boxFormat: 'xyxy' as const,
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: { alpha: 1 / 255.0, beta: 0.0 },
  defaultConfidenceThreshold: 0.25,
  defaultIouThreshold: 0.7,
  defaultMaskThreshold: 0.5,
};

const YOLO26_NANO_SEG_384_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/xnnpack/yolo26_seg_n_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_384_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/coreml/yolo26_seg_n_384_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_384_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/vulkan/yolo26_seg_n_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_512_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/xnnpack/yolo26_seg_n_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_512_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/coreml/yolo26_seg_n_512_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_512_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/vulkan/yolo26_seg_n_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_640_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/xnnpack/yolo26_seg_n_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_640_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/coreml/yolo26_seg_n_640_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_NANO_SEG_640_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/n/vulkan/yolo26_seg_n_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};

const YOLO26_SMALL_SEG_384_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/xnnpack/yolo26_seg_s_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_384_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/coreml/yolo26_seg_s_384_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_384_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/vulkan/yolo26_seg_s_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_512_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/xnnpack/yolo26_seg_s_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_512_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/coreml/yolo26_seg_s_512_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_512_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/vulkan/yolo26_seg_s_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_640_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/xnnpack/yolo26_seg_s_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_640_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/coreml/yolo26_seg_s_640_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_SMALL_SEG_640_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/s/vulkan/yolo26_seg_s_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};

const YOLO26_MEDIUM_SEG_384_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/xnnpack/yolo26_seg_m_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_384_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/coreml/yolo26_seg_m_384_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_384_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/vulkan/yolo26_seg_m_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_512_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/xnnpack/yolo26_seg_m_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_512_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/coreml/yolo26_seg_m_512_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_512_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/vulkan/yolo26_seg_m_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_640_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/xnnpack/yolo26_seg_m_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_640_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/coreml/yolo26_seg_m_640_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_MEDIUM_SEG_640_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/m/vulkan/yolo26_seg_m_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};

const YOLO26_LARGE_SEG_384_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/xnnpack/yolo26_seg_l_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_384_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/coreml/yolo26_seg_l_384_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_384_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/vulkan/yolo26_seg_l_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_512_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/xnnpack/yolo26_seg_l_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_512_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/coreml/yolo26_seg_l_512_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_512_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/vulkan/yolo26_seg_l_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_640_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/xnnpack/yolo26_seg_l_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_640_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/coreml/yolo26_seg_l_640_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_LARGE_SEG_640_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/l/vulkan/yolo26_seg_l_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};

const YOLO26_XLARGE_SEG_384_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/xnnpack/yolo26_seg_x_384_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_384_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/coreml/yolo26_seg_x_384_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_384_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/vulkan/yolo26_seg_x_384_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_512_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/xnnpack/yolo26_seg_x_512_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_512_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/coreml/yolo26_seg_x_512_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_512_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/vulkan/yolo26_seg_x_512_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_640_XNNPACK_INT8: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/xnnpack/yolo26_seg_x_640_xnnpack_int8.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_640_COREML_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/coreml/yolo26_seg_x_640_coreml_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};
const YOLO26_XLARGE_SEG_640_VULKAN_FP16: InstanceSegmenterModel<'xyxy', CocoClassYolo> = {
  modelPath: `${BASE_URL}/YOLO26-seg-ExecuTorch/${VERSION_TAG}/x/vulkan/yolo26_seg_x_640_vulkan_fp16.pte`,
  modelOpts: YOLO26_SEG_OPTS,
};

// =============================================================================
// Text Embeddings
// =============================================================================
const ALL_MINILM_L6_V2_XNNPACK_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/all_minilm_l6_v2_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MINILM_L6_V2_COREML_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/coreml/all_minilm_l6_v2_coreml_int8.pte`,
  tokenizerPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MINILM_L6_V2_COREML_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/coreml/all_minilm_l6_v2_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MINILM_L6_V2_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/vulkan/all_minilm_l6_v2_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MPNET_BASE_V2_XNNPACK_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/all_mpnet_base_v2_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MPNET_BASE_V2_XNNPACK_8DA4W: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/xnnpack/all_mpnet_base_v2_xnnpack_8da4w.pte`,
  tokenizerPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MPNET_BASE_V2_VULKAN_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/vulkan/all_mpnet_base_v2_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const ALL_MPNET_BASE_V2_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/vulkan/all_mpnet_base_v2_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/all-mpnet-base-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MINILM_L6_COS_V1_XNNPACK_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/multi_qa_minilm_l6_cos_v1_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MINILM_L6_COS_V1_COREML_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/coreml/multi_qa_minilm_l6_cos_v1_coreml_int8.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MINILM_L6_COS_V1_COREML_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/coreml/multi_qa_minilm_l6_cos_v1_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MINILM_L6_COS_V1_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/vulkan/multi_qa_minilm_l6_cos_v1_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-MiniLM-L6-cos-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MPNET_BASE_DOT_V1_XNNPACK_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/multi_qa_mpnet_base_dot_v1_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MPNET_BASE_DOT_V1_XNNPACK_8DA4W: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/xnnpack/multi_qa_mpnet_base_dot_v1_xnnpack_8da4w.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MPNET_BASE_DOT_V1_VULKAN_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/vulkan/multi_qa_mpnet_base_dot_v1_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const MULTI_QA_MPNET_BASE_DOT_V1_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/vulkan/multi_qa_mpnet_base_dot_v1_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/multi-qa-mpnet-base-dot-v1-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_EMBEDDINGS: TextEmbedderModel = {
  modelPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/paraphrase_multilingual_minilm_l12_v2_xnnpack_8da4w.pte`,
  tokenizerPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_COREML_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/coreml/paraphrase_multilingual_minilm_l12_v2_coreml_int8.pte`,
  tokenizerPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_COREML_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/coreml/paraphrase_multilingual_minilm_l12_v2_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/vulkan/paraphrase_multilingual_minilm_l12_v2_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/paraphrase-multilingual-MiniLM-L12-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const DISTILUSE_BASE_MULTILINGUAL_CASED_V2_EMBEDDINGS: TextEmbedderModel = {
  modelPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/xnnpack/distiluse_base_multilingual_cased_v2_xnnpack_8da4w.pte`,
  tokenizerPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const DISTILUSE_BASE_MULTILINGUAL_CASED_V2_COREML_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/coreml/distiluse_base_multilingual_cased_v2_coreml_int8.pte`,
  tokenizerPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const DISTILUSE_BASE_MULTILINGUAL_CASED_V2_COREML_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/coreml/distiluse_base_multilingual_cased_v2_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const DISTILUSE_BASE_MULTILINGUAL_CASED_V2_MLX_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/mlx/distiluse_base_multilingual_cased_v2_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const DISTILUSE_BASE_MULTILINGUAL_CASED_V2_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/vulkan/distiluse_base_multilingual_cased_v2_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/distiluse-base-multilingual-cased-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const CLIP_VIT_BASE_PATCH32_TEXT_XNNPACK_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/clip_vit_base_patch32_text_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const CLIP_VIT_BASE_PATCH32_TEXT_COREML_INT8: TextEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/coreml/clip_vit_base_patch32_text_coreml_int8.pte`,
  tokenizerPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const CLIP_VIT_BASE_PATCH32_TEXT_COREML_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/coreml/clip_vit_base_patch32_text_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const CLIP_VIT_BASE_PATCH32_TEXT_VULKAN_FP16: TextEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/vulkan/clip_vit_base_patch32_text_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
};
const LFM2_5_EMBEDDING_350M_EMBEDDINGS: TextEmbedderModel = {
  modelPath: `${BASE_URL}/LFM2.5-Embedding-350M-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/lfm_2_5_embedding_350m_xnnpack_8da4w.pte`,
  tokenizerPath: `${BASE_URL}/LFM2.5-Embedding-350M-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
  defaultPrompt: 'query: ',
};
const LFM2_5_EMBEDDING_350M_MLX_INT4: TextEmbedderModel = {
  modelPath: `${BASE_URL}/LFM2.5-Embedding-350M-ExecuTorch/${VERSION_TAG}/mlx/lfm_2_5_embedding_350m_mlx_int4.pte`,
  tokenizerPath: `${BASE_URL}/LFM2.5-Embedding-350M-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
  defaultPrompt: 'query: ',
};

// =============================================================================
// ColBERT Embeddings
// =============================================================================
// Mirrors the model's PyLate config (`config_sentence_transformers.json`).
const LFM2_5_COLBERT_350M_OPTS = {
  queryPrefixToken: '[Q] ',
  documentPrefixToken: '[D] ',
  queryLength: 32,
  queryExpansionToken: '<|im_end|>',
  bosToken: '<|startoftext|>',
  skiplistTokens: [...'!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'],
};
const LFM2_5_COLBERT_350M_XNNPACK_8DA4W: ColbertEmbedderModel = {
  modelPath: `${BASE_URL}/LFM2.5-ColBERT-350M-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/lfm_2_5_colbert_350m_xnnpack_8da4w.pte`,
  tokenizerPath: `${BASE_URL}/LFM2.5-ColBERT-350M-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
  modelOpts: LFM2_5_COLBERT_350M_OPTS,
};
const LFM2_5_COLBERT_350M_MLX_INT4: ColbertEmbedderModel = {
  modelPath: `${BASE_URL}/LFM2.5-ColBERT-350M-ExecuTorch/${VERSION_TAG}/mlx/lfm_2_5_colbert_350m_mlx_int4.pte`,
  tokenizerPath: `${BASE_URL}/LFM2.5-ColBERT-350M-ExecuTorch/${VERSION_TAG}/tokenizer.json`,
  modelOpts: LFM2_5_COLBERT_350M_OPTS,
};

// =============================================================================
// Image Embeddings
// =============================================================================
// The exported image towers expect CLIP-normalized pixels (mean
// [0.48145466, 0.4578275, 0.40821073], std [0.26862954, 0.26130258, 0.27577711]).
const CLIP_IMAGE_EMBEDDINGS_OPTS = {
  resizeMode: 'stretch' as const,
  interpolation: 'linear' as const,
  normalizeOpts: {
    alpha: [1 / (255.0 * 0.26862954), 1 / (255.0 * 0.26130258), 1 / (255.0 * 0.27577711)],
    beta: [-0.48145466 / 0.26862954, -0.4578275 / 0.26130258, -0.40821073 / 0.27577711],
  },
};
const CLIP_VIT_BASE_PATCH32_IMAGE_XNNPACK_INT8: ImageEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/clip_vit_base_patch32_image_xnnpack_int8.pte`,
  modelOpts: CLIP_IMAGE_EMBEDDINGS_OPTS,
};
const CLIP_VIT_BASE_PATCH32_IMAGE_COREML_FP16: ImageEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/coreml/clip_vit_base_patch32_image_coreml_fp16.pte`,
  modelOpts: CLIP_IMAGE_EMBEDDINGS_OPTS,
};
const CLIP_VIT_BASE_PATCH32_IMAGE_MLX_INT8: ImageEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/mlx/clip_vit_base_patch32_image_mlx_int8.pte`,
  modelOpts: CLIP_IMAGE_EMBEDDINGS_OPTS,
};
const CLIP_VIT_BASE_PATCH32_IMAGE_VULKAN_FP16: ImageEmbedderModel = {
  modelPath: `${BASE_URL}/clip-vit-base-patch32-ExecuTorch/${VERSION_TAG}/vulkan/clip_vit_base_patch32_image_vulkan_fp16.pte`,
  modelOpts: CLIP_IMAGE_EMBEDDINGS_OPTS,
};

// =============================================================================
// Voice Activity Detection
// =============================================================================
const FSMN_VAD_XNNPACK_FP32: FsmnVadModel = {
  modelPath: `${BASE_URL}/fsmn-vad-ExecuTorch/${VERSION_TAG}/xnnpack/fsmn_vad_xnnpack_fp32.pte`,
  defaultOptions: {
    speechThreshold: 0.6,
    minSpeechDurationMs: 250,
    minSilenceDurationMs: 100,
    speechPadMs: 30,
    mergeGapMs: 0,
  },
};

// =============================================================================
// Speech-To-Text
// =============================================================================
const WHISPER_TINY_EN_XNNPACK_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/whisper_tiny_en_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_COREML_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/coreml/whisper_tiny_en_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_MLX_BF16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_tiny_en_mlx_bf16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_MLX_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_tiny_en_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_VULKAN_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_tiny_en_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_VULKAN_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_tiny_en_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_QNN_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_tiny_en_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_EN_QNN_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_tiny_en_qnn_int8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const WHISPER_TINY_XNNPACK_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/whisper_tiny_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_COREML_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/coreml/whisper_tiny_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_MLX_BF16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_tiny_mlx_bf16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_MLX_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_tiny_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_VULKAN_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_tiny_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_VULKAN_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_tiny_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_QNN_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_tiny_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_TINY_QNN_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_tiny_qnn_int8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-tiny-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const WHISPER_BASE_EN_XNNPACK_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/whisper_base_en_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_COREML_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/coreml/whisper_base_en_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_MLX_BF16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_base_en_mlx_bf16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_MLX_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_base_en_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_VULKAN_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_base_en_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_VULKAN_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_base_en_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_QNN_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_base_en_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_EN_QNN_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_base_en_qnn_int8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const WHISPER_BASE_XNNPACK_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/whisper_base_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_COREML_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/coreml/whisper_base_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_MLX_BF16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_base_mlx_bf16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_MLX_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_base_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_VULKAN_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_base_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_VULKAN_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_base_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_QNN_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_base_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_BASE_QNN_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_base_qnn_int8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-base-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const WHISPER_SMALL_EN_XNNPACK_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/whisper_small_en_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_EN_COREML_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/coreml/whisper_small_en_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_EN_MLX_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_small_en_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_EN_VULKAN_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_small_en_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_EN_VULKAN_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_small_en_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_EN_QNN_FP16: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_small_en_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_EN_QNN_INT8: WhisperSttModel<'en'> = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_small_en_qnn_int8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small.en-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: ['en'],
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const WHISPER_SMALL_XNNPACK_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/whisper_small_xnnpack_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_COREML_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/coreml/whisper_small_coreml_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_MLX_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/mlx/whisper_small_mlx_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_VULKAN_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_small_vulkan_fp16.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_VULKAN_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/whisper_small_vulkan_int8.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_QNN_FP16: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_small_qnn_fp16_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const WHISPER_SMALL_QNN_INT8: WhisperSttModel = {
  name: 'whisper',
  modelPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/qnn/whisper_small_qnn_int8_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: `${BASE_URL}/whisper-small-ExecuTorch/${NEXT_VERSION_TAG}/tokenizer.json`,
  supportedLanguages: WHISPER_LANGUAGES,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const QWEN3_ASR_0_6B_TOKENIZER = `${BASE_URL}/Qwen3-ASR-ExecuTorch/${VERSION_TAG}/0_6b/tokenizer.json`;
const QWEN3_ASR_0_6B_XNNPACK_8DA4W: Qwen3AsrSttModel = {
  name: 'qwen3-asr',
  modelPath: `${BASE_URL}/Qwen3-ASR-ExecuTorch/${VERSION_TAG}/0_6b/xnnpack/qwen3_asr_0_6b_xnnpack_8da4w.pte`,
  tokenizerPath: QWEN3_ASR_0_6B_TOKENIZER,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};
const QWEN3_ASR_0_6B_MLX_COREML_INT4: Qwen3AsrSttModel = {
  name: 'qwen3-asr',
  modelPath: `${BASE_URL}/Qwen3-ASR-ExecuTorch/${VERSION_TAG}/0_6b/mlx/qwen3_asr_0_6b_coreml_mlx_4w.pte`,
  tokenizerPath: QWEN3_ASR_0_6B_TOKENIZER,
  vadModel: FSMN_VAD_XNNPACK_FP32,
};

const COHERE_TRANSCRIBE_NANO_BASE_URL = `${BASE_URL}/cohere-transcribe-2.0-nano-ExecuTorch/${NEXT_VERSION_TAG}`;
const COHERE_TRANSCRIBE_NANO_ASSETS = {
  name: 'cohere-transcribe',
  tokenizerPath: `${COHERE_TRANSCRIBE_NANO_BASE_URL}/tokenizer.json`,
  alignmentTokenizerPath: `${COHERE_TRANSCRIBE_NANO_BASE_URL}/alignment_tokenizer.json`,
  vadModel: FSMN_VAD_XNNPACK_FP32,
} as const;
const COHERE_TRANSCRIBE_NANO_XNNPACK_8DA4W: CohereTranscribeSttModel = {
  ...COHERE_TRANSCRIBE_NANO_ASSETS,
  modelPath: `${COHERE_TRANSCRIBE_NANO_BASE_URL}/xnnpack/cohere_transcribe_2_0_nano_xnnpack_8da4w.pte`,
};
const COHERE_TRANSCRIBE_NANO_QNN_A16W4: CohereTranscribeSttModel = {
  ...COHERE_TRANSCRIBE_NANO_ASSETS,
  modelPath: `${COHERE_TRANSCRIBE_NANO_BASE_URL}/qnn/cohere_transcribe_2_0_nano_qnn_a16w4_${QNN_HTP_ARCH ?? 'v81'}.pte`,
};
const COHERE_TRANSCRIBE_NANO_VULKAN_8DA4W: CohereTranscribeSttModel = {
  ...COHERE_TRANSCRIBE_NANO_ASSETS,
  modelPath: `${COHERE_TRANSCRIBE_NANO_BASE_URL}/vulkan/cohere_transcribe_2_0_nano_vulkan_8da4w.pte`,
};
const COHERE_TRANSCRIBE_NANO_MLX_4W: CohereTranscribeSttModel = {
  ...COHERE_TRANSCRIBE_NANO_ASSETS,
  modelPath: `${COHERE_TRANSCRIBE_NANO_BASE_URL}/mlx/cohere_transcribe_2_0_nano_mlx_4w.pte`,
};

// =============================================================================
// Text to Image
// =============================================================================
const SDXS_512_DREAMSHAPER_TOKENIZER = `${BASE_URL}/sdxs-512-dreamshaper-ExecuTorch/${VERSION_TAG}/tokenizer.json`;
const SDXS_512_DREAMSHAPER_XNNPACK_INT8: SdxsTextToImageModel = {
  modelPath: `${BASE_URL}/sdxs-512-dreamshaper-ExecuTorch/${VERSION_TAG}/xnnpack/sdxs_512_dreamshaper_xnnpack_int8.pte`,
  tokenizerPath: SDXS_512_DREAMSHAPER_TOKENIZER,
};
const SDXS_512_DREAMSHAPER_COREML_FP16: SdxsTextToImageModel = {
  modelPath: `${BASE_URL}/sdxs-512-dreamshaper-ExecuTorch/${VERSION_TAG}/coreml/sdxs_512_dreamshaper_coreml_fp16.pte`,
  tokenizerPath: SDXS_512_DREAMSHAPER_TOKENIZER,
};
const SDXS_512_DREAMSHAPER_VULKAN_FP16: SdxsTextToImageModel = {
  modelPath: `${BASE_URL}/sdxs-512-dreamshaper-ExecuTorch/${VERSION_TAG}/vulkan/sdxs_512_dreamshaper_vulkan_fp16.pte`,
  tokenizerPath: SDXS_512_DREAMSHAPER_TOKENIZER,
};

// =============================================================================
// Text to Speech
// =============================================================================
const SUPERTONIC_DEFAULT_VOICE_STYLES = SUPERTONIC_DEFAULT_VOICE_NAMES.reduce(
  (acc, name) => ({
    ...acc,
    [name]: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/voice_styles/${name}.json`,
  }),
  {} as Record<SupertonicDefaultVoiceName, string>
);

const SUPERTONIC_3_XNNPACK_INT8: SupertonicTtsModel<SupertonicDefaultVoiceName> = {
  name: 'supertonic',
  modelPaths: {
    durationPredictor: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/duration_predictor_xnnpack_fp32.pte`,
    vectorEstimator: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/vector_estimator_xnnpack_int8.pte`,
    textEncoder: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/text_encoder_xnnpack_fp32.pte`,
    vocoder: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/xnnpack/vocoder_xnnpack_int8.pte`,
  },
  unicodeIndexerPath: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/unicode_indexer.json`,
  voiceStyles: SUPERTONIC_DEFAULT_VOICE_STYLES,
};

const SUPERTONIC_3_MLX_FP32: SupertonicTtsModel<SupertonicDefaultVoiceName> = {
  name: 'supertonic',
  modelPaths: {
    durationPredictor: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/mlx/duration_predictor_mlx_fp32.pte`,
    vectorEstimator: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/mlx/vector_estimator_mlx_fp32.pte`,
    textEncoder: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/mlx/text_encoder_mlx_fp32.pte`,
    vocoder: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/mlx/vocoder_mlx_fp32.pte`,
  },
  unicodeIndexerPath: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/unicode_indexer.json`,
  voiceStyles: SUPERTONIC_DEFAULT_VOICE_STYLES,
};

const SUPERTONIC_3_VULKAN_FP16: SupertonicTtsModel<SupertonicDefaultVoiceName> = {
  name: 'supertonic',
  modelPaths: {
    durationPredictor: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/duration_predictor_vulkan_fp16.pte`,
    vectorEstimator: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/vector_estimator_vulkan_fp16.pte`,
    textEncoder: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/text_encoder_vulkan_fp16.pte`,
    vocoder: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/vulkan/vocoder_vulkan_fp16.pte`,
  },
  unicodeIndexerPath: `${BASE_URL}/supertonic-ExecuTorch/${NEXT_VERSION_TAG}/unicode_indexer.json`,
  voiceStyles: SUPERTONIC_DEFAULT_VOICE_STYLES,
};

const KOKORO_ROOT = `${BASE_URL}/Kokoro-82M-ExecuTorch/${VERSION_TAG}`;
const KOKORO_PHONEMIZER_ROOT = `${KOKORO_ROOT}/phonemizer`;

const kokoroModelPaths = (
  backend: 'xnnpack' | 'coreml',
  variant: 'std' | 'pl' | 'de',
  dir: string
) => ({
  durationPredictor: `${KOKORO_ROOT}/${backend}/${dir}/duration_predictor_${variant}_${backend}_fp32.pte`,
  synthesizer: `${KOKORO_ROOT}/${backend}/${dir}/synthesizer_${variant}_${backend}_fp32.pte`,
});

const kokoroVoices = <const N extends string>(names: readonly N[], root = KOKORO_ROOT) =>
  names.reduce(
    (acc, name) => ({ ...acc, [name]: `${root}/voices/${name}.bin` }),
    {} as Record<N, string>
  );

// English relies on a part-of-speech tagger and a pronunciation lexicon; the
// remaining languages are phonemized by a neural grapheme-to-phoneme model.
const kokoroEnglishPhonemizer = (lang: 'en-us' | 'en-gb') => ({
  lang,
  taggerSource: `${KOKORO_PHONEMIZER_ROOT}/${lang}/tags.json`,
  lexiconSource: `${KOKORO_PHONEMIZER_ROOT}/${lang}/lexicon.json`,
  neuralModelSource: `${KOKORO_PHONEMIZER_ROOT}/${lang}/phonemizer_${lang.replace('-', '_')}.pte`,
});

const kokoroNeuralPhonemizer = <
  const L extends Exclude<PhonemizerLanguage, 'en-us' | 'en-gb' | 'zh'>,
>(
  lang: L
) => ({
  lang,
  neuralModelSource: `${KOKORO_PHONEMIZER_ROOT}/${lang}/phonemizer_${lang}.pte`,
});

// Chinese is published from the next tag. Its phonemizer segments the text
// into words, with the segmenter data in the tagger slot, and reads each word
// from the lexicon. Upstream's zf_xiaoni is left out: it is unintelligible even
// in the reference PyTorch model.
const KOKORO_NEXT_ROOT = `${BASE_URL}/Kokoro-82M-ExecuTorch/${VERSION_TAG}`;
const KOKORO_ZH_PHONEMIZER = {
  lang: 'zh' as const,
  taggerSource: `${KOKORO_NEXT_ROOT}/phonemizer/zh/segmenter.json`,
  lexiconSource: `${KOKORO_NEXT_ROOT}/phonemizer/zh/lexicon.json`,
};
const KOKORO_ZH_VOICES = kokoroVoices(
  ['zf_xiaobei', 'zf_xiaoxiao', 'zf_xiaoyi', 'zm_yunjian', 'zm_yunxi', 'zm_yunxia', 'zm_yunyang'],
  KOKORO_NEXT_ROOT
);
type KokoroZhVoice = keyof typeof KOKORO_ZH_VOICES;

const KOKORO_EN_US_XNNPACK_FP32: KokoroTtsModel<
  'af_heart' | 'af_river' | 'af_sarah' | 'am_adam' | 'am_michael' | 'am_santa'
> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroEnglishPhonemizer('en-us'),
  voices: kokoroVoices(['af_heart', 'af_river', 'af_sarah', 'am_adam', 'am_michael', 'am_santa']),
};
const KOKORO_EN_GB_XNNPACK_FP32: KokoroTtsModel<'bf_emma' | 'bm_daniel'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroEnglishPhonemizer('en-gb'),
  voices: kokoroVoices(['bf_emma', 'bm_daniel']),
};
const KOKORO_ES_XNNPACK_FP32: KokoroTtsModel<'ef_dora' | 'em_alex'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('es'),
  voices: kokoroVoices(['ef_dora', 'em_alex']),
};
const KOKORO_FR_XNNPACK_FP32: KokoroTtsModel<'ff_siwis'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('fr'),
  voices: kokoroVoices(['ff_siwis']),
};
const KOKORO_IT_XNNPACK_FP32: KokoroTtsModel<'if_sara' | 'im_nicola'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('it'),
  voices: kokoroVoices(['if_sara', 'im_nicola']),
};
const KOKORO_PT_XNNPACK_FP32: KokoroTtsModel<'pf_dora' | 'pm_santa'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('pt'),
  voices: kokoroVoices(['pf_dora', 'pm_santa']),
};
const KOKORO_HI_XNNPACK_FP32: KokoroTtsModel<'hf_alpha' | 'hm_omega' | 'hm_psi'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('hi'),
  voices: kokoroVoices(['hf_alpha', 'hm_omega', 'hm_psi']),
};
const KOKORO_PL_XNNPACK_FP32: KokoroTtsModel<'pm_mateusz'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'pl', 'polish'),
  phonemizer: kokoroNeuralPhonemizer('pl'),
  voices: kokoroVoices(['pm_mateusz']),
};
const KOKORO_DE_XNNPACK_FP32: KokoroTtsModel<'df_anna'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'de', 'german'),
  phonemizer: kokoroNeuralPhonemizer('de'),
  voices: kokoroVoices(['df_anna']),
};
const KOKORO_ZH_XNNPACK_FP32: KokoroTtsModel<KokoroZhVoice> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('xnnpack', 'std', 'standard'),
  phonemizer: KOKORO_ZH_PHONEMIZER,
  voices: KOKORO_ZH_VOICES,
};

// Core ML counterparts: the same weights, phonemizer and voices as the XNNPACK
// presets, only the `.pte` files differ. Their token axis is fixed at 128, so
// the pipeline pads every chunk up to it. iOS only.
const KOKORO_EN_US_COREML_FP32: KokoroTtsModel<
  'af_heart' | 'af_river' | 'af_sarah' | 'am_adam' | 'am_michael' | 'am_santa'
> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroEnglishPhonemizer('en-us'),
  voices: kokoroVoices(['af_heart', 'af_river', 'af_sarah', 'am_adam', 'am_michael', 'am_santa']),
};
const KOKORO_EN_GB_COREML_FP32: KokoroTtsModel<'bf_emma' | 'bm_daniel'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroEnglishPhonemizer('en-gb'),
  voices: kokoroVoices(['bf_emma', 'bm_daniel']),
};
const KOKORO_ES_COREML_FP32: KokoroTtsModel<'ef_dora' | 'em_alex'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('es'),
  voices: kokoroVoices(['ef_dora', 'em_alex']),
};
const KOKORO_FR_COREML_FP32: KokoroTtsModel<'ff_siwis'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('fr'),
  voices: kokoroVoices(['ff_siwis']),
};
const KOKORO_IT_COREML_FP32: KokoroTtsModel<'if_sara' | 'im_nicola'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('it'),
  voices: kokoroVoices(['if_sara', 'im_nicola']),
};
const KOKORO_PT_COREML_FP32: KokoroTtsModel<'pf_dora' | 'pm_santa'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('pt'),
  voices: kokoroVoices(['pf_dora', 'pm_santa']),
};
const KOKORO_HI_COREML_FP32: KokoroTtsModel<'hf_alpha' | 'hm_omega' | 'hm_psi'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: kokoroNeuralPhonemizer('hi'),
  voices: kokoroVoices(['hf_alpha', 'hm_omega', 'hm_psi']),
};

const KOKORO_PL_COREML_FP32: KokoroTtsModel<'pm_mateusz'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'pl', 'polish'),
  phonemizer: kokoroNeuralPhonemizer('pl'),
  voices: kokoroVoices(['pm_mateusz']),
};
const KOKORO_DE_COREML_FP32: KokoroTtsModel<'df_anna'> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'de', 'german'),
  phonemizer: kokoroNeuralPhonemizer('de'),
  voices: kokoroVoices(['df_anna']),
};
const KOKORO_ZH_COREML_FP32: KokoroTtsModel<KokoroZhVoice> = {
  name: 'kokoro',
  modelPaths: kokoroModelPaths('coreml', 'std', 'standard'),
  phonemizer: KOKORO_ZH_PHONEMIZER,
  voices: KOKORO_ZH_VOICES,
};

// The backbone, tokenizer and voices live in the model's own repo, the one
// registry repo without an -ExecuTorch name; the codec in the Higgs tokenizer's.
// v0.11.1 until 1.1.0: Reverb's v1.0.0 tag holds ExecuTorch 1.4.1 MLX and
// Vulkan exports (#1682).
const REVERB_ROOT = `${BASE_URL}/Reverb-TTS/${PREVIOUS_VERSION_TAG}`;
const REVERB_CODEC_ROOT = `${BASE_URL}/higgs-audio-v2-tokenizer-ExecuTorch/${VERSION_TAG}`;
const REVERB_TOKENIZER = `${REVERB_ROOT}/model/tokenizer.json`;
const REVERB_DEFAULT_VOICES = REVERB_DEFAULT_VOICE_NAMES.reduce(
  (acc, name) => ({ ...acc, [name]: `${REVERB_ROOT}/voices/${name}.json` }),
  {} as Record<ReverbDefaultVoiceName, string>
);

const REVERB_MLX_COREML_FP16: ReverbTtsModel<ReverbDefaultVoiceName> = {
  name: 'reverb',
  modelPaths: {
    backbone: `${REVERB_ROOT}/model/executorch/mlx/fp16/reverb_mlx_fp16.pte`,
    codecDecoder: `${REVERB_CODEC_ROOT}/decoder/coreml/fp16/codec_decoder_coreml_fp16.pte`,
    codecEncoder: `${REVERB_CODEC_ROOT}/encoder/coreml/int8/codec_encoder_coreml_int8.pte`,
  },
  tokenizerPath: REVERB_TOKENIZER,
  voices: REVERB_DEFAULT_VOICES,
};
const REVERB_MLX_COREML_INT8: ReverbTtsModel<ReverbDefaultVoiceName> = {
  name: 'reverb',
  modelPaths: {
    backbone: `${REVERB_ROOT}/model/executorch/mlx/int8/reverb_mlx_int8.pte`,
    codecDecoder: `${REVERB_CODEC_ROOT}/decoder/coreml/fp16/codec_decoder_coreml_fp16.pte`,
    codecEncoder: `${REVERB_CODEC_ROOT}/encoder/coreml/int8/codec_encoder_coreml_int8.pte`,
  },
  tokenizerPath: REVERB_TOKENIZER,
  voices: REVERB_DEFAULT_VOICES,
};
const REVERB_MLX_COREML_INT4: ReverbTtsModel<ReverbDefaultVoiceName> = {
  name: 'reverb',
  modelPaths: {
    backbone: `${REVERB_ROOT}/model/executorch/mlx/int4/reverb_mlx_int4.pte`,
    codecDecoder: `${REVERB_CODEC_ROOT}/decoder/coreml/fp16/codec_decoder_coreml_fp16.pte`,
    codecEncoder: `${REVERB_CODEC_ROOT}/encoder/coreml/int4/codec_encoder_coreml_int4.pte`,
  },
  tokenizerPath: REVERB_TOKENIZER,
  voices: REVERB_DEFAULT_VOICES,
};
const REVERB_VULKAN_INT4: ReverbTtsModel<ReverbDefaultVoiceName> = {
  name: 'reverb',
  modelPaths: {
    backbone: `${REVERB_ROOT}/model/executorch/vulkan/int4/reverb_vulkan_int4.pte`,
    codecDecoder: `${REVERB_CODEC_ROOT}/decoder/vulkan/fp16/codec_decoder_vulkan_fp16.pte`,
    codecEncoder: `${REVERB_CODEC_ROOT}/encoder/vulkan/int8/codec_encoder_vulkan_int8.pte`,
  },
  tokenizerPath: REVERB_TOKENIZER,
  voices: REVERB_DEFAULT_VOICES,
};
// The backbone on the Hexagon NPU, the codec on the GPU as in VULKAN_INT4.
// Resolves to this device's Hexagon version; off Snapdragon the v81 file stands
// in, and DEFAULT never picks it there.
const REVERB_QNN_VULKAN_INT4: ReverbTtsModel<ReverbDefaultVoiceName> = {
  name: 'reverb',
  modelPaths: {
    backbone: `${REVERB_ROOT}/model/executorch/qnn/int4/reverb_qnn_int4_${QNN_HTP_ARCH ?? 'v81'}.pte`,
    codecDecoder: `${REVERB_CODEC_ROOT}/decoder/vulkan/fp16/codec_decoder_vulkan_fp16.pte`,
    codecEncoder: `${REVERB_CODEC_ROOT}/encoder/vulkan/int8/codec_encoder_vulkan_int8.pte`,
  },
  tokenizerPath: REVERB_TOKENIZER,
  voices: REVERB_DEFAULT_VOICES,
};
// The backbone and the codec on the CPU, where no accelerator is linked. The
// backbone's attention and parts of the codec are fp16: they need a CPU with
// fp16 arithmetic (ARMv8.2).
const REVERB_XNNPACK_8DA8W: ReverbTtsModel<ReverbDefaultVoiceName> = {
  name: 'reverb',
  modelPaths: {
    backbone: `${REVERB_ROOT}/model/executorch/xnnpack/int8a8/reverb_xnnpack_8da8w.pte`,
    codecDecoder: `${REVERB_CODEC_ROOT}/decoder/xnnpack/fp16/codec_decoder_xnnpack_fp16.pte`,
    codecEncoder: `${REVERB_CODEC_ROOT}/encoder/xnnpack/int8/codec_encoder_xnnpack_int8.pte`,
  },
  tokenizerPath: REVERB_TOKENIZER,
  voices: REVERB_DEFAULT_VOICES,
};

// =============================================================================
// Privacy Filter
// =============================================================================
// Token-level PII detectors over a BIOES label space. Both presets share the
// o200k tokenizer, whose <|endoftext|> id doubles as the pad token; only the
// label space differs between them. The pad token lives in each model's config
// so a future model on a different tokenizer can declare its own.
const O200K_PAD_TOKEN_ID = 199999;

const PRIVACY_FILTER_OPENAI_TOKENIZER = `${BASE_URL}/openai-privacy-filter-ExecuTorch/${VERSION_TAG}/tokenizer.json`;
const PRIVACY_FILTER_OPENAI_OPTS = {
  labelNames: PRIVACY_FILTER_OPENAI_LABELS,
  padTokenId: O200K_PAD_TOKEN_ID,
};
const PRIVACY_FILTER_OPENAI_XNNPACK_8DA4W: PrivacyFilterModel<PrivacyFilterOpenaiLabel> = {
  modelPath: `${BASE_URL}/openai-privacy-filter-ExecuTorch/${VERSION_TAG}/xnnpack/privacy_filter_openai_xnnpack_8da4w.pte`,
  tokenizerPath: PRIVACY_FILTER_OPENAI_TOKENIZER,
  modelOpts: PRIVACY_FILTER_OPENAI_OPTS,
};
const PRIVACY_FILTER_OPENAI_MLX_INT4: PrivacyFilterModel<PrivacyFilterOpenaiLabel> = {
  modelPath: `${BASE_URL}/openai-privacy-filter-ExecuTorch/${VERSION_TAG}/mlx/privacy_filter_openai_mlx_int4.pte`,
  tokenizerPath: PRIVACY_FILTER_OPENAI_TOKENIZER,
  modelOpts: PRIVACY_FILTER_OPENAI_OPTS,
};

const PRIVACY_FILTER_NEMOTRON_TOKENIZER = `${BASE_URL}/privacy-filter-nemotron-ExecuTorch/${VERSION_TAG}/tokenizer.json`;
const PRIVACY_FILTER_NEMOTRON_OPTS = {
  labelNames: PRIVACY_FILTER_NEMOTRON_LABELS,
  padTokenId: O200K_PAD_TOKEN_ID,
};
const PRIVACY_FILTER_NEMOTRON_XNNPACK_8DA4W: PrivacyFilterModel<PrivacyFilterNemotronLabel> = {
  modelPath: `${BASE_URL}/privacy-filter-nemotron-ExecuTorch/${VERSION_TAG}/xnnpack/privacy_filter_nemotron_xnnpack_8da4w.pte`,
  tokenizerPath: PRIVACY_FILTER_NEMOTRON_TOKENIZER,
  modelOpts: PRIVACY_FILTER_NEMOTRON_OPTS,
};
const PRIVACY_FILTER_NEMOTRON_MLX_INT8: PrivacyFilterModel<PrivacyFilterNemotronLabel> = {
  modelPath: `${BASE_URL}/privacy-filter-nemotron-ExecuTorch/${VERSION_TAG}/mlx/privacy_filter_nemotron_mlx_int8.pte`,
  tokenizerPath: PRIVACY_FILTER_NEMOTRON_TOKENIZER,
  modelOpts: PRIVACY_FILTER_NEMOTRON_OPTS,
};

// =============================================================================
// Decision Making
// =============================================================================
const D1_OMNI_600M_BASE_URL = `${BASE_URL}/d1-omni-600M-ExecuTorch/${NEXT_VERSION_TAG}`;
const D1_OMNI_600M_TOKENIZER = `${D1_OMNI_600M_BASE_URL}/tokenizer.json`;

const D1_OMNI_600M_XNNPACK_8DA8W: D1DecisionModel = {
  modelPath: `${D1_OMNI_600M_BASE_URL}/xnnpack/d1_omni_600m_xnnpack_8da8w.pte`,
  tokenizerPath: D1_OMNI_600M_TOKENIZER,
};

const D1_OMNI_600M_QNN_XNNPACK_8DA8W: D1DecisionModel = {
  modelPath: `${D1_OMNI_600M_BASE_URL}/qnn/d1_omni_600m_qnn_8da8w_${QNN_HTP_ARCH ?? 'v81'}.pte`,
  tokenizerPath: D1_OMNI_600M_TOKENIZER,
};

const D1_OMNI_600M_MLX_COREML_XNNPACK_INT8: D1DecisionModel = {
  modelPath: `${D1_OMNI_600M_BASE_URL}/mlx/d1_omni_600m_coreml_mlx_int8.pte`,
  tokenizerPath: D1_OMNI_600M_TOKENIZER,
};

// =============================================================================
// EmbeddingGemma
// =============================================================================
const EMBEDDINGGEMMA_2_BASE_URL = `${BASE_URL}/embeddinggemma-2-ExecuTorch/${NEXT_VERSION_TAG}`;
const EMBEDDINGGEMMA_2_TOKENIZER = `${EMBEDDINGGEMMA_2_BASE_URL}/tokenizer.json`;
const EMBEDDINGGEMMA_2_XNNPACK_8DA4W: GemmaEmbedderModel = {
  modelPath: `${EMBEDDINGGEMMA_2_BASE_URL}/xnnpack/embeddinggemma_2_xnnpack_8da4w.pte`,
  tokenizerPath: EMBEDDINGGEMMA_2_TOKENIZER,
};
const EMBEDDINGGEMMA_2_MLX_XNNPACK_INT8: GemmaEmbedderModel = {
  modelPath: `${EMBEDDINGGEMMA_2_BASE_URL}/mlx/embeddinggemma_2_xnnpack_mlx_int8.pte`,
  tokenizerPath: EMBEDDINGGEMMA_2_TOKENIZER,
};
const EMBEDDINGGEMMA_2_MLX_COREML_INT8: GemmaEmbedderModel = {
  modelPath: `${EMBEDDINGGEMMA_2_BASE_URL}/mlx/embeddinggemma_2_coreml_mlx_int8.pte`,
  tokenizerPath: EMBEDDINGGEMMA_2_TOKENIZER,
};

// =============================================================================
// Tokenizers
// =============================================================================
const ALL_MINILM_L6_V2_TOKENIZER = `${BASE_URL}/all-MiniLM-L6-v2-ExecuTorch/${VERSION_TAG}/tokenizer.json`;

// =============================================================================
// OCR
// =============================================================================
const PPOCRV6_OPTS = { defaultConfidenceThreshold: 0.5 };

// Every OCR export is mixed-precision, and the tag in each filename below names
// the DETECTOR's precision only: `pp_ocrv6_xnnpack_int8.pte` is an int8 DBNet
// paired with an fp32 SVTR recognizer, kept fp32 because int8 is lossy on the
// SVTR attention stack.
const PPOCRV6_CHARSET = `${BASE_URL}/PP-OCRv6-ExecuTorch/${VERSION_TAG}/charset.json`;
const PPOCRV6_SMALL_XNNPACK_INT8: PaddleOcrModel = {
  modelPath: `${BASE_URL}/PP-OCRv6-ExecuTorch/${VERSION_TAG}/xnnpack/pp_ocrv6_xnnpack_int8.pte`,
  charsetPath: PPOCRV6_CHARSET,
  modelOpts: PPOCRV6_OPTS,
};
const PPOCRV6_SMALL_COREML_INT8: PaddleOcrModel = {
  modelPath: `${BASE_URL}/PP-OCRv6-ExecuTorch/${VERSION_TAG}/coreml/pp_ocrv6_coreml_int8.pte`,
  charsetPath: PPOCRV6_CHARSET,
  modelOpts: PPOCRV6_OPTS,
};
const PPOCRV6_SMALL_VULKAN_FP16: PaddleOcrModel = {
  modelPath: `${BASE_URL}/PP-OCRv6-ExecuTorch/${VERSION_TAG}/vulkan/pp_ocrv6_vulkan_fp16.pte`,
  charsetPath: PPOCRV6_CHARSET,
  modelOpts: PPOCRV6_OPTS,
};

// =============================================================================
// Translation
// =============================================================================
const OPUS_MT_BASE_URL = `${BASE_URL}/opus-mt-ExecuTorch/${VERSION_TAG}`;

const OPUS_MT_EN_DE_XNNPACK_INT8: MarianTranslatorModel = {
  name: 'marian',
  modelPath: `${OPUS_MT_BASE_URL}/en_de/xnnpack/opus_mt_en_de_xnnpack_int8.pte`,
  tokenizerPath: `${OPUS_MT_BASE_URL}/en_de/tokenizer.json`,
  sourceLanguage: 'en',
  targetLanguage: 'de',
};
const OPUS_MT_DE_EN_XNNPACK_INT8: MarianTranslatorModel = {
  name: 'marian',
  modelPath: `${OPUS_MT_BASE_URL}/de_en/xnnpack/opus_mt_de_en_xnnpack_int8.pte`,
  tokenizerPath: `${OPUS_MT_BASE_URL}/de_en/tokenizer.json`,
  sourceLanguage: 'de',
  targetLanguage: 'en',
};
const OPUS_MT_EN_ES_XNNPACK_INT8: MarianTranslatorModel = {
  name: 'marian',
  modelPath: `${OPUS_MT_BASE_URL}/en_es/xnnpack/opus_mt_en_es_xnnpack_int8.pte`,
  tokenizerPath: `${OPUS_MT_BASE_URL}/en_es/tokenizer.json`,
  sourceLanguage: 'en',
  targetLanguage: 'es',
};
const OPUS_MT_ES_EN_XNNPACK_INT8: MarianTranslatorModel = {
  name: 'marian',
  modelPath: `${OPUS_MT_BASE_URL}/es_en/xnnpack/opus_mt_es_en_xnnpack_int8.pte`,
  tokenizerPath: `${OPUS_MT_BASE_URL}/es_en/tokenizer.json`,
  sourceLanguage: 'es',
  targetLanguage: 'en',
};
const OPUS_MT_EN_FR_XNNPACK_INT8: MarianTranslatorModel = {
  name: 'marian',
  modelPath: `${OPUS_MT_BASE_URL}/en_fr/xnnpack/opus_mt_en_fr_xnnpack_int8.pte`,
  tokenizerPath: `${OPUS_MT_BASE_URL}/en_fr/tokenizer.json`,
  sourceLanguage: 'en',
  targetLanguage: 'fr',
};
const OPUS_MT_FR_EN_XNNPACK_INT8: MarianTranslatorModel = {
  name: 'marian',
  modelPath: `${OPUS_MT_BASE_URL}/fr_en/xnnpack/opus_mt_fr_en_xnnpack_int8.pte`,
  tokenizerPath: `${OPUS_MT_BASE_URL}/fr_en/tokenizer.json`,
  sourceLanguage: 'fr',
  targetLanguage: 'en',
};

const VERSORMT_EU10_BASE_URL = `${BASE_URL}/versorMT-EU10/${VERSION_TAG}/model`;

const VERSORMT_EU10_XNNPACK_INT8: VersorTranslatorModel = {
  name: 'versor',
  modelPath: `${VERSORMT_EU10_BASE_URL}/executorch/xnnpack/int8/versormt_eu10_xnnpack_int8.pte`,
  tokenizerPath: `${VERSORMT_EU10_BASE_URL}/tokenizer.json`,
  languages: VERSORMT_EU10_LANGUAGES,
};
const VERSORMT_EU10_MLX_INT8: VersorTranslatorModel = {
  name: 'versor',
  modelPath: `${VERSORMT_EU10_BASE_URL}/executorch/mlx/int8/versormt_eu10_mlx_int8.pte`,
  tokenizerPath: `${VERSORMT_EU10_BASE_URL}/tokenizer.json`,
  languages: VERSORMT_EU10_LANGUAGES,
};

const EUROLLM_BASE_URL = `${BASE_URL}/EuroLLM-1.7B-Instruct-ExecuTorch/${VERSION_TAG}/1_7b`;

const EUROLLM_PROMPT = {
  template:
    'Translate the following {source} source text to {target}:\n{source}: {text} \n{target}: ',
  languageNames: EUROLLM_LANGUAGES,
};

const EUROLLM_1_7B_XNNPACK_8DA8W: LLMTranslatorModel = {
  name: 'llm',
  modelPath: `${EUROLLM_BASE_URL}/xnnpack/eurollm_1_7b_xnnpack_8da8w.pte`,
  tokenizerPath: `${EUROLLM_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${EUROLLM_BASE_URL}/tokenizer_config.json`,
  prompt: EUROLLM_PROMPT,
};
const EUROLLM_1_7B_MLX_INT8: LLMTranslatorModel = {
  name: 'llm',
  modelPath: `${BASE_URL}/EuroLLM-1.7B-Instruct-ExecuTorch/${VERSION_TAG}/1_7b/mlx/eurollm_1_7b_mlx_int8.pte`,
  tokenizerPath: `${EUROLLM_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${EUROLLM_BASE_URL}/tokenizer_config.json`,
  prompt: EUROLLM_PROMPT,
};

const HY_MT2_BASE_URL = `${BASE_URL}/Hy-MT2-1.8B-ExecuTorch/${VERSION_TAG}/1_8b`;

// The model card names only the target. Pairs with Chinese take its Chinese
// prompt, with Chinese language names.
const HY_MT2_PROMPT_ZH = {
  template: '将以下文本翻译为{target}，注意只需要输出翻译后的结果，不要额外解释：\n\n{text}',
  languageNames: HY_MT2_LANGUAGES_ZH,
};
const HY_MT2_PROMPTS = {
  prompt: {
    template:
      'Translate the following text into {target}. Note that you should only output ' +
      'the translated result without any additional explanation:\n\n{text}',
    languageNames: HY_MT2_LANGUAGES,
  },
  promptOverrides: { 'zh': HY_MT2_PROMPT_ZH, 'zh-Hant': HY_MT2_PROMPT_ZH, 'yue': HY_MT2_PROMPT_ZH },
};

const HY_MT2_1_8B_XNNPACK_8DA4W: LLMTranslatorModel = {
  name: 'llm',
  modelPath: `${HY_MT2_BASE_URL}/xnnpack/hy_mt2_1_8b_xnnpack_8da4w.pte`,
  tokenizerPath: `${HY_MT2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HY_MT2_BASE_URL}/tokenizer_config.json`,
  ...HY_MT2_PROMPTS,
};
const HY_MT2_1_8B_MLX_INT8: LLMTranslatorModel = {
  name: 'llm',
  modelPath: `${BASE_URL}/Hy-MT2-1.8B-ExecuTorch/${VERSION_TAG}/1_8b/mlx/hy_mt2_1_8b_mlx_int8.pte`,
  tokenizerPath: `${HY_MT2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HY_MT2_BASE_URL}/tokenizer_config.json`,
  ...HY_MT2_PROMPTS,
};

// =============================================================================
// LLMs
// =============================================================================
const MINICPM5_BASE_URL = `${BASE_URL}/MiniCPM5-2B-ExecuTorch/${VERSION_TAG}`;

const MINICPM5_2B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${MINICPM5_BASE_URL}/xnnpack/minicpm_5_2b_xnnpack_8da4w.pte`,
  tokenizerPath: `${MINICPM5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${MINICPM5_BASE_URL}/tokenizer_config.json`,
};
const MINICPM5_2B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/MiniCPM5-2B-ExecuTorch/${VERSION_TAG}/mlx/minicpm_5_2b_mlx_4w.pte`,
  tokenizerPath: `${MINICPM5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${MINICPM5_BASE_URL}/tokenizer_config.json`,
};

const LFM2_5_BASE_URL = `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}`;

const LFM2_5_1_2B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM2_5_BASE_URL}/1_2b/xnnpack/lfm_2_5_1_2b_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/1_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/1_2b/tokenizer_config.json`,
};
const LFM2_5_1_2B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/1_2b/mlx/lfm_2_5_1_2b_mlx_int4.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/1_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/1_2b/tokenizer_config.json`,
};
const LFM2_5_350M_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM2_5_BASE_URL}/350m/xnnpack/lfm_2_5_350m_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/350m/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/350m/tokenizer_config.json`,
};
const LFM2_5_350M_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/350m/mlx/lfm_2_5_350m_mlx_int4.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/350m/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/350m/tokenizer_config.json`,
};

const LFM2_5_2_6B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM2_5_BASE_URL}/2_6b/xnnpack/lfm_2_5_2_6b_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/2_6b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/2_6b/tokenizer_config.json`,
};
const LFM2_5_2_6B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/2_6b/mlx/lfm_2_5_2_6b_mlx_int4.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/2_6b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/2_6b/tokenizer_config.json`,
};

const LFM2_5_VL_PREPROCESSOR_CONFIG = {
  image: {
    visionToken: { start: '<|image_start|>', end: '<|image_end|>' },
    targetShape: [1, 3, 512, 512] as const,
    preprocessorOpts: {
      resizeMode: 'letterbox' as const,
      interpolation: 'linear' as const,
      normalizeOpts: { alpha: 1.0, beta: 0.0 },
    },
  },
};
const LFM2_5_VL_450M_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM2_5_BASE_URL}/vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_450m/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_450m/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};
const LFM2_5_VL_450M_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/vl_450m/mlx/lfm_2_5_vl_450m_mlx_int4.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_450m/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_450m/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};
const LFM2_5_VL_1_6B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM2_5_BASE_URL}/vl_1_6b/xnnpack/lfm_2_5_vl_1_6b_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};
const LFM2_5_VL_450M_VULKAN_8DA4W: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/vl_450m/vulkan/lfm_2_5_vl_450m_vulkan_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_450m/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_450m/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};
const LFM2_5_VL_1_6B_VULKAN_8DA4W: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/vl_1_6b/vulkan/lfm_2_5_vl_1_6b_vulkan_8da4w.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};
const LFM2_5_VL_1_6B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/vl_1_6b/mlx/lfm_2_5_vl_1_6b_mlx_int4.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};
const LFM2_5_VL_1_6B_MLX_INT8: LLMModel = {
  modelPath: `${BASE_URL}/LFM2.5-ExecuTorch/${VERSION_TAG}/vl_1_6b/mlx/lfm_2_5_vl_1_6b_mlx_int8.pte`,
  tokenizerPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer.json`,
  tokenizerConfigPath: `${LFM2_5_BASE_URL}/vl_1_6b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM2_5_VL_PREPROCESSOR_CONFIG,
};

// v0.11.1 until 1.1.0: LFM3's v1.0.0 tag holds ExecuTorch 1.4.1 exports (#1682).
const LFM3_BASE_URL = `${BASE_URL}/LFM3-ExecuTorch/${PREVIOUS_VERSION_TAG}`;

const LFM3_1_7B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/1_7b/xnnpack/lfm_3_1_7b_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/1_7b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/1_7b/tokenizer_config.json`,
};
const LFM3_1_7B_MLX_INT4: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/1_7b/mlx/lfm_3_1_7b_mlx_int4.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/1_7b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/1_7b/tokenizer_config.json`,
};
const LFM3_1_7B_MLX_INT8: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/1_7b/mlx/lfm_3_1_7b_mlx_int8.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/1_7b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/1_7b/tokenizer_config.json`,
};

const LFM3_VL_PREPROCESSOR_CONFIG = {
  image: {
    visionToken: { start: '<|vision_start|>', end: '<|vision_end|>' },
    targetShape: [1, 3, 512, 512] as const,
    preprocessorOpts: {
      resizeMode: 'letterbox' as const,
      interpolation: 'linear' as const,
      normalizeOpts: { alpha: 1.0, beta: 0.0 },
    },
  },
};
const LFM3_VL_2B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/vl_2b/xnnpack/lfm_3_vl_2b_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/vl_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/vl_2b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM3_VL_PREPROCESSOR_CONFIG,
};
const LFM3_VL_2B_MLX_INT4: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/vl_2b/mlx/lfm_3_vl_2b_mlx_int4.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/vl_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/vl_2b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM3_VL_PREPROCESSOR_CONFIG,
};
const LFM3_VL_2B_MLX_INT8: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/vl_2b/mlx/lfm_3_vl_2b_mlx_int8.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/vl_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/vl_2b/tokenizer_config.json`,
  modalities: ['image'],
  preprocessorConfig: LFM3_VL_PREPROCESSOR_CONFIG,
};

// LFM3-Audio is exported for audio in, text out. Its prompt marks a clip with
// a bare run of <|audio|> tokens, so the sentinel has no start/end markers.
const LFM3_AUDIO_PREPROCESSOR_CONFIG = {
  audio: {
    audioToken: { start: '', end: '' },
  },
};
const LFM3_AUDIO_2B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/audio_2b/xnnpack/lfm_3_audio_2b_xnnpack_8da4w.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/audio_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/audio_2b/tokenizer_config.json`,
  modalities: ['audio'],
  preprocessorConfig: LFM3_AUDIO_PREPROCESSOR_CONFIG,
};
const LFM3_AUDIO_2B_MLX_INT4: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/audio_2b/mlx/lfm_3_audio_2b_mlx_int4.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/audio_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/audio_2b/tokenizer_config.json`,
  modalities: ['audio'],
  preprocessorConfig: LFM3_AUDIO_PREPROCESSOR_CONFIG,
};
const LFM3_AUDIO_2B_MLX_INT8: LLMModel = {
  modelPath: `${LFM3_BASE_URL}/audio_2b/mlx/lfm_3_audio_2b_mlx_int8.pte`,
  tokenizerPath: `${LFM3_BASE_URL}/audio_2b/tokenizer.json`,
  tokenizerConfigPath: `${LFM3_BASE_URL}/audio_2b/tokenizer_config.json`,
  modalities: ['audio'],
  preprocessorConfig: LFM3_AUDIO_PREPROCESSOR_CONFIG,
};

const BIELIK_V3_1_5B_BASE_URL = `${BASE_URL}/Bielik-1.5B-v3.0-Instruct-ExecuTorch/${VERSION_TAG}`;

const BIELIK_V3_1_5B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${BIELIK_V3_1_5B_BASE_URL}/xnnpack/bielik_v3_0_1_5b_xnnpack_8da4w.pte`,
  tokenizerPath: `${BIELIK_V3_1_5B_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${BIELIK_V3_1_5B_BASE_URL}/tokenizer_config.json`,
};

const LLAMA3_2_BASE_URL = `${BASE_URL}/Llama-3.2-ExecuTorch/${VERSION_TAG}`;

const LLAMA3_2_3B_SPINQUANT: LLMModel = {
  modelPath: `${LLAMA3_2_BASE_URL}/3b/xnnpack/llama_3_2_3b_xnnpack_spinquant.pte`,
  tokenizerPath: `${LLAMA3_2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${LLAMA3_2_BASE_URL}/tokenizer_config.json`,
};
const LLAMA3_2_1B_SPINQUANT: LLMModel = {
  modelPath: `${LLAMA3_2_BASE_URL}/1b/xnnpack/llama_3_2_1b_xnnpack_spinquant.pte`,
  tokenizerPath: `${LLAMA3_2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${LLAMA3_2_BASE_URL}/tokenizer_config.json`,
};
const LLAMA3_2_1B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Llama-3.2-ExecuTorch/${VERSION_TAG}/1b/mlx/llama_3_2_1b_mlx_int4.pte`,
  tokenizerPath: `${LLAMA3_2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${LLAMA3_2_BASE_URL}/tokenizer_config.json`,
};
const LLAMA3_2_3B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Llama-3.2-ExecuTorch/${VERSION_TAG}/3b/mlx/llama_3_2_3b_mlx_int4.pte`,
  tokenizerPath: `${LLAMA3_2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${LLAMA3_2_BASE_URL}/tokenizer_config.json`,
};

const SMOLLM2_BASE_URL = `${BASE_URL}/SmolLM2-ExecuTorch/${VERSION_TAG}`;

const SMOLLM2_135M_8DA8W: LLMModel = {
  modelPath: `${SMOLLM2_BASE_URL}/135m/xnnpack/smollm2_135m_xnnpack_8da8w.pte`,
  tokenizerPath: `${SMOLLM2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${SMOLLM2_BASE_URL}/tokenizer_config.json`,
};
const SMOLLM2_360M_8DA8W: LLMModel = {
  modelPath: `${SMOLLM2_BASE_URL}/360m/xnnpack/smollm2_360m_xnnpack_8da8w.pte`,
  tokenizerPath: `${SMOLLM2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${SMOLLM2_BASE_URL}/tokenizer_config.json`,
};
const SMOLLM2_1_7B_8DA8W: LLMModel = {
  modelPath: `${SMOLLM2_BASE_URL}/1_7b/xnnpack/smollm2_1_7b_xnnpack_8da8w.pte`,
  tokenizerPath: `${SMOLLM2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${SMOLLM2_BASE_URL}/tokenizer_config.json`,
};
const SMOLLM2_135M_MLX_INT8: LLMModel = {
  modelPath: `${BASE_URL}/SmolLM2-ExecuTorch/${VERSION_TAG}/135m/mlx/smollm2_135m_mlx_int8.pte`,
  tokenizerPath: `${SMOLLM2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${SMOLLM2_BASE_URL}/tokenizer_config.json`,
};
const SMOLLM2_360M_MLX_INT8: LLMModel = {
  modelPath: `${BASE_URL}/SmolLM2-ExecuTorch/${VERSION_TAG}/360m/mlx/smollm2_360m_mlx_int8.pte`,
  tokenizerPath: `${SMOLLM2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${SMOLLM2_BASE_URL}/tokenizer_config.json`,
};
const SMOLLM2_1_7B_MLX_INT8: LLMModel = {
  modelPath: `${BASE_URL}/SmolLM2-ExecuTorch/${VERSION_TAG}/1_7b/mlx/smollm2_1_7b_mlx_int8.pte`,
  tokenizerPath: `${SMOLLM2_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${SMOLLM2_BASE_URL}/tokenizer_config.json`,
};

const HAMMER2_1_BASE_URL = `${BASE_URL}/Hammer2.1-ExecuTorch/${VERSION_TAG}`;

const HAMMER2_1_0_5B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${HAMMER2_1_BASE_URL}/0_5b/xnnpack/hammer_2_1_0_5b_xnnpack_8da4w.pte`,
  tokenizerPath: `${HAMMER2_1_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HAMMER2_1_BASE_URL}/tokenizer_config.json`,
};
const HAMMER2_1_1_5B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${HAMMER2_1_BASE_URL}/1_5b/xnnpack/hammer_2_1_1_5b_xnnpack_8da4w.pte`,
  tokenizerPath: `${HAMMER2_1_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HAMMER2_1_BASE_URL}/tokenizer_config.json`,
};
const HAMMER2_1_3B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${HAMMER2_1_BASE_URL}/3b/xnnpack/hammer_2_1_3b_xnnpack_8da4w.pte`,
  tokenizerPath: `${HAMMER2_1_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HAMMER2_1_BASE_URL}/tokenizer_config.json`,
};
const HAMMER2_1_0_5B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Hammer2.1-ExecuTorch/${VERSION_TAG}/0_5b/mlx/hammer_2_1_0_5b_mlx_int4.pte`,
  tokenizerPath: `${HAMMER2_1_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HAMMER2_1_BASE_URL}/tokenizer_config.json`,
};
const HAMMER2_1_1_5B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Hammer2.1-ExecuTorch/${VERSION_TAG}/1_5b/mlx/hammer_2_1_1_5b_mlx_int4.pte`,
  tokenizerPath: `${HAMMER2_1_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HAMMER2_1_BASE_URL}/tokenizer_config.json`,
};
const HAMMER2_1_3B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Hammer2.1-ExecuTorch/${VERSION_TAG}/3b/mlx/hammer_2_1_3b_mlx_int4.pte`,
  tokenizerPath: `${HAMMER2_1_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${HAMMER2_1_BASE_URL}/tokenizer_config.json`,
};

const PHI4_MINI_BASE_URL = `${BASE_URL}/Phi-4-mini-instruct-ExecuTorch/${VERSION_TAG}`;

const PHI4_MINI_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${PHI4_MINI_BASE_URL}/xnnpack/phi_4_mini_xnnpack_8da4w.pte`,
  tokenizerPath: `${PHI4_MINI_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${PHI4_MINI_BASE_URL}/tokenizer_config.json`,
};
const PHI4_MINI_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Phi-4-mini-instruct-ExecuTorch/${VERSION_TAG}/mlx/phi_4_mini_mlx_int4.pte`,
  tokenizerPath: `${PHI4_MINI_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${PHI4_MINI_BASE_URL}/tokenizer_config.json`,
};

const QWEN2_5_BASE_URL = `${BASE_URL}/Qwen2.5-ExecuTorch/${VERSION_TAG}`;

const QWEN2_5_0_5B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${QWEN2_5_BASE_URL}/0_5b/xnnpack/qwen_2_5_0_5b_xnnpack_8da4w.pte`,
  tokenizerPath: `${QWEN2_5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN2_5_BASE_URL}/tokenizer_config.json`,
};
const QWEN2_5_1_5B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${QWEN2_5_BASE_URL}/1_5b/xnnpack/qwen_2_5_1_5b_xnnpack_8da4w.pte`,
  tokenizerPath: `${QWEN2_5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN2_5_BASE_URL}/tokenizer_config.json`,
};
const QWEN2_5_3B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${QWEN2_5_BASE_URL}/3b/xnnpack/qwen_2_5_3b_xnnpack_8da4w.pte`,
  tokenizerPath: `${QWEN2_5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN2_5_BASE_URL}/tokenizer_config.json`,
};
const QWEN2_5_0_5B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Qwen2.5-ExecuTorch/${VERSION_TAG}/0_5b/mlx/qwen_2_5_0_5b_mlx_int4.pte`,
  tokenizerPath: `${QWEN2_5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN2_5_BASE_URL}/tokenizer_config.json`,
};
const QWEN2_5_1_5B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Qwen2.5-ExecuTorch/${VERSION_TAG}/1_5b/mlx/qwen_2_5_1_5b_mlx_int4.pte`,
  tokenizerPath: `${QWEN2_5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN2_5_BASE_URL}/tokenizer_config.json`,
};
const QWEN2_5_3B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Qwen2.5-ExecuTorch/${VERSION_TAG}/3b/mlx/qwen_2_5_3b_mlx_int4.pte`,
  tokenizerPath: `${QWEN2_5_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN2_5_BASE_URL}/tokenizer_config.json`,
};

const GEMMA4_BASE_URL = `${BASE_URL}/gemma-4-E2B-it-text-ExecuTorch/${VERSION_TAG}`;
// v0.11.1 until 1.1.0: the omni repo's v1.0.0 tag holds ExecuTorch 1.4.1
// exports (#1682). The text-only repo above has no such conflict.
const GEMMA4_OMNI_BASE_URL = `${BASE_URL}/gemma-4-E2B-it-ExecuTorch/${PREVIOUS_VERSION_TAG}`;

const GEMMA4_OMNI_PREPROCESSOR_CONFIG = {
  image: {
    visionToken: { start: '<|image>', end: '<image|>' },
    targetShape: [1, 3, 448, 640] as const,
    preprocessorOpts: {
      resizeMode: 'letterbox' as const,
      interpolation: 'linear' as const,
      normalizeOpts: { alpha: 1.0, beta: 0.0 },
    },
  },
  audio: {
    audioToken: { start: '<|audio>', end: '<audio|>' },
  },
};

const GEMMA4_E2B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${GEMMA4_BASE_URL}/e2b/xnnpack/gemma_4_e2b_xnnpack_8da4w.pte`,
  tokenizerPath: `${GEMMA4_BASE_URL}/e2b/tokenizer.json`,
  tokenizerConfigPath: `${GEMMA4_BASE_URL}/e2b/tokenizer_config.json`,
};
const GEMMA4_E2B_VULKAN_8DA4W: LLMModel = {
  modelPath: `${BASE_URL}/gemma-4-E2B-it-text-ExecuTorch/${VERSION_TAG}/e2b/vulkan/gemma_4_e2b_vulkan_8da4w.pte`,
  tokenizerPath: `${GEMMA4_BASE_URL}/e2b/tokenizer.json`,
  tokenizerConfigPath: `${GEMMA4_BASE_URL}/e2b/tokenizer_config.json`,
};
const GEMMA4_E2B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/gemma-4-E2B-it-text-ExecuTorch/${VERSION_TAG}/e2b/mlx/gemma_4_e2b_mlx_int4.pte`,
  tokenizerPath: `${GEMMA4_BASE_URL}/e2b/tokenizer.json`,
  tokenizerConfigPath: `${GEMMA4_BASE_URL}/e2b/tokenizer_config.json`,
};
const GEMMA4_OMNI_E2B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${GEMMA4_OMNI_BASE_URL}/e2b/xnnpack/gemma_4_e2b_xnnpack_8da4w.pte`,
  tokenizerPath: `${GEMMA4_BASE_URL}/e2b/tokenizer.json`,
  tokenizerConfigPath: `${GEMMA4_BASE_URL}/e2b/tokenizer_config.json`,
  modalities: ['image', 'audio'],
  preprocessorConfig: GEMMA4_OMNI_PREPROCESSOR_CONFIG,
};
const GEMMA4_OMNI_E2B_VULKAN_8DA4W: LLMModel = {
  modelPath: `${BASE_URL}/gemma-4-E2B-it-ExecuTorch/${PREVIOUS_VERSION_TAG}/e2b/vulkan/gemma_4_e2b_vulkan_8da4w.pte`,
  tokenizerPath: `${GEMMA4_BASE_URL}/e2b/tokenizer.json`,
  tokenizerConfigPath: `${GEMMA4_BASE_URL}/e2b/tokenizer_config.json`,
  modalities: ['image', 'audio'],
  preprocessorConfig: GEMMA4_OMNI_PREPROCESSOR_CONFIG,
};
const GEMMA4_OMNI_E2B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/gemma-4-E2B-it-ExecuTorch/${PREVIOUS_VERSION_TAG}/e2b/mlx/gemma_4_e2b_mlx_int4.pte`,
  tokenizerPath: `${GEMMA4_BASE_URL}/e2b/tokenizer.json`,
  tokenizerConfigPath: `${GEMMA4_BASE_URL}/e2b/tokenizer_config.json`,
  modalities: ['image', 'audio'],
  preprocessorConfig: GEMMA4_OMNI_PREPROCESSOR_CONFIG,
};

const QWEN3_BASE_URL = `${BASE_URL}/Qwen3-ExecuTorch/${VERSION_TAG}`;

const QWEN3_0_6B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${QWEN3_BASE_URL}/0_6b/xnnpack/qwen_3_0_6b_xnnpack_8da4w.pte`,
  tokenizerPath: `${QWEN3_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN3_BASE_URL}/tokenizer_config.json`,
};
const QWEN3_1_7B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${QWEN3_BASE_URL}/1_7b/xnnpack/qwen_3_1_7b_xnnpack_8da4w.pte`,
  tokenizerPath: `${QWEN3_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN3_BASE_URL}/tokenizer_config.json`,
};
const QWEN3_4B_XNNPACK_8DA4W: LLMModel = {
  modelPath: `${QWEN3_BASE_URL}/4b/xnnpack/qwen_3_4b_xnnpack_8da4w.pte`,
  tokenizerPath: `${QWEN3_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN3_BASE_URL}/tokenizer_config.json`,
};
const QWEN3_0_6B_MLX_INT8: LLMModel = {
  modelPath: `${BASE_URL}/Qwen3-ExecuTorch/${VERSION_TAG}/0_6b/mlx/qwen_3_0_6b_mlx_int8.pte`,
  tokenizerPath: `${QWEN3_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN3_BASE_URL}/tokenizer_config.json`,
};
const QWEN3_1_7B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Qwen3-ExecuTorch/${VERSION_TAG}/1_7b/mlx/qwen_3_1_7b_mlx_int4.pte`,
  tokenizerPath: `${QWEN3_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN3_BASE_URL}/tokenizer_config.json`,
};
const QWEN3_4B_MLX_INT4: LLMModel = {
  modelPath: `${BASE_URL}/Qwen3-ExecuTorch/${VERSION_TAG}/4b/mlx/qwen_3_4b_mlx_int4.pte`,
  tokenizerPath: `${QWEN3_BASE_URL}/tokenizer.json`,
  tokenizerConfigPath: `${QWEN3_BASE_URL}/tokenizer_config.json`,
};

/**
 * Registry of pre-configured ExecuTorch models.
 *
 * This provides Hugging Face repository URLs and baseline configurations for
 * tasks, allowing quick model loading and execution without manual option
 * setup.
 *
 * Models published for more than one backend expose their exports as named
 * variants (`XNNPACK_INT8`, `COREML_FP16`, ...) plus a `DEFAULT` alias. The
 * alias is chosen for the device the app runs on: Core ML then MLX on iOS
 * hardware, Vulkan on Android, XNNPACK as the fallback everywhere and the only
 * option on the iOS simulator — always narrowed to the backends the app
 * actually linked in. Reach for a named variant to override that.
 * @category Models
 */
export const models = {
  /**
   * Image classification models that categorize input images into pre-defined
   * classes.
   */
  classification: {
    /**
     * EfficientNetV2-S image classification model pre-trained on ImageNet-1k
     * (1000 categories, see {@link IMAGENET1K_LABELS}). Compact and efficient
     * architecture providing high accuracy for general-purpose image
     * classification.
     */
    // int8 keeps its squeeze-excitation blocks fp32: 75.0% top-1 on 1000
    // ImageNetV2 images against fp32's 75.8%, still 2.2x faster than fp32.
    EFFICIENTNET_V2_S: variants({
      XNNPACK_INT8: EFFICIENTNET_V2_S_XNNPACK_INT8,
      COREML_FP16: EFFICIENTNET_V2_S_COREML_FP16,
      QNN_A16W8: EFFICIENTNET_V2_S_QNN_A16W8,
      QNN_A8W8: EFFICIENTNET_V2_S_QNN_A8W8,
    }),
  },

  /**
   * Artistic style transfer models that re-style input images according to
   * artwork patterns.
   */
  styleTransfer: {
    /**
     * Fast neural style transfer model generating a vibrant, artistic "Candy"
     * style effect.
     */
    CANDY: variants({
      XNNPACK_INT8: STYLE_TRANSFER_CANDY_XNNPACK_INT8,
      COREML_FP16: STYLE_TRANSFER_CANDY_COREML_FP16,
      VULKAN_FP16: STYLE_TRANSFER_CANDY_VULKAN_FP16,
    }),
    /**
     * Fast neural style transfer model applying a classic tile mosaic artistic
     * pattern.
     */
    MOSAIC: variants({
      XNNPACK_INT8: STYLE_TRANSFER_MOSAIC_XNNPACK_INT8,
      COREML_FP16: STYLE_TRANSFER_MOSAIC_COREML_FP16,
      VULKAN_FP16: STYLE_TRANSFER_MOSAIC_VULKAN_FP16,
    }),
    /**
     * Fast neural style transfer model applying a painterly "Rain Princess" oil
     * painting aesthetic.
     */
    RAIN_PRINCESS: variants({
      XNNPACK_INT8: STYLE_TRANSFER_RAIN_PRINCESS_XNNPACK_INT8,
      COREML_FP16: STYLE_TRANSFER_RAIN_PRINCESS_COREML_FP16,
      VULKAN_FP16: STYLE_TRANSFER_RAIN_PRINCESS_VULKAN_FP16,
    }),
    /**
     * Fast neural style transfer model applying Francis Picabia's "Udnie"
     * abstract art style.
     */
    UDNIE: variants({
      XNNPACK_INT8: STYLE_TRANSFER_UDNIE_XNNPACK_INT8,
      COREML_FP16: STYLE_TRANSFER_UDNIE_COREML_FP16,
      VULKAN_FP16: STYLE_TRANSFER_UDNIE_VULKAN_FP16,
    }),
  },

  /**
   * Depth estimation models that predict a floating-point depth value per pixel.
   */
  depthEstimation: {
    /**
     * Depth Anything V2 Small with a ViT-S/14 backbone. Predicts relative inverse
     * depth from a single image; larger values indicate closer regions.
     */
    DEPTH_ANYTHING_V2_SMALL: variants({
      XNNPACK_INT8: DEPTH_ANYTHING_V2_SMALL_XNNPACK_INT8,
      XNNPACK_FP32: DEPTH_ANYTHING_V2_SMALL_XNNPACK_FP32,
      COREML_FP16: DEPTH_ANYTHING_V2_SMALL_COREML_FP16,
      VULKAN_FP16: DEPTH_ANYTHING_V2_SMALL_VULKAN_FP16,
      QNN_FP16: DEPTH_ANYTHING_V2_SMALL_QNN_FP16,
    }),
    /**
     * Depth Anything 3 Small, exported for single-image relative depth.
     * Larger values indicate farther regions.
     */
    DEPTH_ANYTHING_V3_SMALL: variants({
      XNNPACK_INT8: DEPTH_ANYTHING_V3_SMALL_XNNPACK_INT8,
      XNNPACK_FP32: DEPTH_ANYTHING_V3_SMALL_XNNPACK_FP32,
      COREML_FP16: DEPTH_ANYTHING_V3_SMALL_COREML_FP16,
      VULKAN_FP16: DEPTH_ANYTHING_V3_SMALL_VULKAN_FP16,
      QNN_FP16: DEPTH_ANYTHING_V3_SMALL_QNN_FP16,
    }),
    /**
     * ZipDepth Base NPU with a 384 × 384 input for low-latency depth estimation.
     * Predicts relative inverse depth; larger values indicate closer regions.
     */
    ZIPDEPTH_BASE: variants({
      XNNPACK_FP32: ZIPDEPTH_BASE_XNNPACK_FP32,
      COREML_FP32: ZIPDEPTH_BASE_COREML_FP32,
      VULKAN_FP16: ZIPDEPTH_BASE_VULKAN_FP16,
      QNN_FP16: ZIPDEPTH_BASE_QNN_FP16,
    }),
  },

  /**
   * Image inpainting models that fill a masked region of a photo with
   * plausible content, for object removal and photo cleanup.
   */
  inpainting: {
    /**
     * MI-GAN, a mobile inpainting GAN trained on Places2 (scenes) and FFHQ
     * (faces). The size names the resolution the model runs at; the photo is
     * resized to it, so larger photos work at either size, with `SIZE_512`
     * keeping more detail at a higher cost.
     */
    MIGAN: family({
      /** Places2 checkpoint at 512x512, the default for general photos. */
      SIZE_512: variants({
        XNNPACK_FP16: MIGAN_512_XNNPACK_FP16,
        COREML_FP16: MIGAN_512_COREML_FP16,
        VULKAN_FP16: MIGAN_512_VULKAN_FP16,
      }),
      /** Places2 checkpoint at 256x256, for lower latency. */
      SIZE_256: variants({
        XNNPACK_FP16: MIGAN_256_XNNPACK_FP16,
        COREML_FP16: MIGAN_256_COREML_FP16,
        VULKAN_FP16: MIGAN_256_VULKAN_FP16,
      }),
      /**
       * FFHQ checkpoint at 256x256, trained on faces. Reconstructs eyes and
       * mouths where the scene checkpoints smear them.
       */
      FACES_256: variants({
        XNNPACK_FP16: MIGAN_FACES_256_XNNPACK_FP16,
        COREML_FP16: MIGAN_FACES_256_COREML_FP16,
        VULKAN_FP16: MIGAN_FACES_256_VULKAN_FP16,
      }),
    }),
  },

  /**
   * Semantic segmentation models that classify each pixel into target object or
   * background classes.
   */
  semanticSegmentation: {
    /**
     * Lightweight portrait selfie segmentation model for real-time person vs
     * background separation. Categorizes pixels into `background` and `person`.
     * Ideal for background blur and replacement effects.
     */
    SELFIE_SEGMENTATION: variants({
      XNNPACK_FP32: SELFIE_SEGMENTATION_XNNPACK_FP32,
      COREML_FP16: SELFIE_SEGMENTATION_COREML_FP16,
    }),
    /**
     * MediaPipe Selfie Segmentation, landscape orientation. A separate
     * 256x144 checkpoint rather than a resize of the portrait model.
     */
    SELFIE_SEGMENTATION_LANDSCAPE: variants({
      XNNPACK_FP32: SELFIE_SEGMENTATION_LANDSCAPE_XNNPACK_FP32,
      COREML_FP16: SELFIE_SEGMENTATION_LANDSCAPE_COREML_FP16,
    }),
    /**
     * Lightweight U²-Netp foreground segmentation at 320x320 for objects and
     * people. Returns a soft grayscale foreground mask for background removal.
     * INT8 and Vulkan FP16 retain sensitive operations in FP32.
     */
    U2NETP: variants({
      XNNPACK_FP32: U2NETP_XNNPACK_FP32,
      XNNPACK_INT8: U2NETP_XNNPACK_INT8,
      COREML_FP16: U2NETP_COREML_FP16,
      COREML_FP32: U2NETP_COREML_FP32,
      VULKAN_FP16: U2NETP_VULKAN_FP16,
    }),
    /**
     * Lite R-ASPP semantic segmentation model with MobileNetV3-Large backbone
     * (21 classes, see {@link PASCAL_VOC_LABELS}). Optimized for low-latency,
     * real-time pixel-level segmentation on mobile devices.
     */
    LRASPP_MOBILENET_V3_LARGE: variants({
      XNNPACK_INT8: LRASPP_MOBILENET_V3_LARGE_XNNPACK_INT8,
      COREML_FP16: LRASPP_MOBILENET_V3_LARGE_COREML_FP16,
      QNN_A8W8: LRASPP_MOBILENET_V3_LARGE_QNN_A8W8,
    }),
    /**
     * DeepLabV3 semantic segmentation model with ResNet-50 backbone (21
     * classes, see {@link PASCAL_VOC_LABELS}). High-accuracy segmentation
     * utilizing atrous spatial pyramid pooling.
     */
    DEEPLAB_V3_RESNET50: variants({
      XNNPACK_INT8: DEEPLAB_V3_RESNET50_XNNPACK_INT8,
      COREML_FP16: DEEPLAB_V3_RESNET50_COREML_FP16,
      QNN_A8W8: DEEPLAB_V3_RESNET50_QNN_A8W8,
    }),
    /**
     * DeepLabV3 semantic segmentation model with ResNet-101 backbone (21
     * classes, see {@link PASCAL_VOC_LABELS}). High-capacity backbone for
     * maximum segmentation detail and boundary accuracy.
     */
    DEEPLAB_V3_RESNET101: variants({
      XNNPACK_INT8: DEEPLAB_V3_RESNET101_XNNPACK_INT8,
      COREML_FP16: DEEPLAB_V3_RESNET101_COREML_FP16,
      QNN_A8W8: DEEPLAB_V3_RESNET101_QNN_A8W8,
    }),
    /**
     * DeepLabV3 semantic segmentation model with MobileNetV3-Large backbone (21
     * classes, see {@link PASCAL_VOC_LABELS}). Combines DeepLabV3 feature
     * extraction quality with a lightweight mobile backbone.
     */
    // int8 keeps the stem and the classifier convolution fp32: 68.88 mIoU on
    // 300 VOC2012 val images against fp32's 69.13.
    DEEPLAB_V3_MOBILENET_V3_LARGE: variants({
      XNNPACK_INT8: DEEPLAB_V3_MOBILENET_V3_LARGE_XNNPACK_INT8,
      COREML_FP16: DEEPLAB_V3_MOBILENET_V3_LARGE_COREML_FP16,
      QNN_A8W8: DEEPLAB_V3_MOBILENET_V3_LARGE_QNN_A8W8,
    }),
    /**
     * Fully Convolutional Network (FCN) semantic segmentation model with
     * ResNet-50 backbone (21 classes, see {@link PASCAL_VOC_LABELS}).
     */
    FCN_RESNET50: variants({
      XNNPACK_INT8: FCN_RESNET50_XNNPACK_INT8,
      COREML_FP16: FCN_RESNET50_COREML_FP16,
      QNN_A8W8: FCN_RESNET50_QNN_A8W8,
    }),
    /**
     * Fully Convolutional Network (FCN) semantic segmentation model with
     * ResNet-101 backbone (21 classes, see {@link PASCAL_VOC_LABELS}).
     */
    FCN_RESNET101: variants({
      XNNPACK_INT8: FCN_RESNET101_XNNPACK_INT8,
      COREML_FP16: FCN_RESNET101_COREML_FP16,
      QNN_A8W8: FCN_RESNET101_QNN_A8W8,
    }),
  },

  /**
   * Object detection models that identify object locations and bounding boxes.
   */
  objectDetection: {
    /**
     * SSDLite object detector with MobileNetV3-Large backbone trained on COCO
     * (see {@link COCO_CLASSES}) at 320x320 resolution. Fast, lightweight
     * detector suited for real-time mobile applications.
     */
    SSDLITE320_MOBILENET_V3_LARGE: variants({
      XNNPACK_FP32: SSDLITE320_MOBILENET_V3_LARGE_XNNPACK_FP32,
      COREML_FP16: SSDLITE320_MOBILENET_V3_LARGE_COREML_FP16,
      QNN_FP16: SSDLITE320_MOBILENET_V3_LARGE_QNN_FP16,
    }),
    /**
     * RF-DETR (Roboflow Detection Transformer) Nano variant trained on COCO
     * (see {@link COCO_CLASSES}). Modern end-to-end DINOv2-based transformer
     * object detector.
     */
    RFDETR_NANO: variants({
      XNNPACK_INT8: RFDETR_NANO_DETECTOR_XNNPACK_INT8,
      COREML_FP16: RFDETR_NANO_DETECTOR_COREML_FP16,
      VULKAN_FP16: RFDETR_NANO_DETECTOR_VULKAN_FP16,
      QNN_FP16: RFDETR_NANO_DETECTOR_QNN_FP16,
    }),
    /**
     * Ultralytics YOLO26 real-time object detection models trained on COCO (80
     * classes, see {@link COCO_CLASSES_YOLO}). Available across multiple scale
     * sizes (NANO, SMALL, MEDIUM, LARGE, XLARGE) and resolutions (384x384,
     * 512x512, 640x640).
     */
    YOLO26: family({
      /**
       * Nano scale YOLO26 object detection model. High speed, ultra low
       * latency.
       */
      NANO: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_NANO_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_NANO_384_COREML_FP16,
          VULKAN_FP16: YOLO26_NANO_384_VULKAN_FP16,
          QNN_FP16: YOLO26_NANO_384_QNN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_NANO_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_NANO_512_COREML_FP16,
          VULKAN_FP16: YOLO26_NANO_512_VULKAN_FP16,
          QNN_FP16: YOLO26_NANO_512_QNN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_NANO_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_NANO_640_COREML_FP16,
          VULKAN_FP16: YOLO26_NANO_640_VULKAN_FP16,
          QNN_FP16: YOLO26_NANO_640_QNN_FP16,
        }),
      }),
      /**
       * Small scale YOLO26 object detection model. Balanced latency and
       * accuracy.
       */
      SMALL: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_SMALL_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_SMALL_384_COREML_FP16,
          VULKAN_FP16: YOLO26_SMALL_384_VULKAN_FP16,
          QNN_FP16: YOLO26_SMALL_384_QNN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_SMALL_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_SMALL_512_COREML_FP16,
          VULKAN_FP16: YOLO26_SMALL_512_VULKAN_FP16,
          QNN_FP16: YOLO26_SMALL_512_QNN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_SMALL_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_SMALL_640_COREML_FP16,
          VULKAN_FP16: YOLO26_SMALL_640_VULKAN_FP16,
          QNN_FP16: YOLO26_SMALL_640_QNN_FP16,
        }),
      }),
      /**
       * Medium scale YOLO26 object detection model. Higher precision for
       * complex scenes.
       */
      MEDIUM: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_MEDIUM_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_MEDIUM_384_COREML_FP16,
          VULKAN_FP16: YOLO26_MEDIUM_384_VULKAN_FP16,
          QNN_FP16: YOLO26_MEDIUM_384_QNN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_MEDIUM_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_MEDIUM_512_COREML_FP16,
          VULKAN_FP16: YOLO26_MEDIUM_512_VULKAN_FP16,
          QNN_FP16: YOLO26_MEDIUM_512_QNN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_MEDIUM_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_MEDIUM_640_COREML_FP16,
          VULKAN_FP16: YOLO26_MEDIUM_640_VULKAN_FP16,
          QNN_FP16: YOLO26_MEDIUM_640_QNN_FP16,
        }),
      }),
      /**
       * Large scale YOLO26 object detection model. High accuracy model variant.
       */
      LARGE: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_LARGE_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_LARGE_384_COREML_FP16,
          VULKAN_FP16: YOLO26_LARGE_384_VULKAN_FP16,
          QNN_FP16: YOLO26_LARGE_384_QNN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_LARGE_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_LARGE_512_COREML_FP16,
          VULKAN_FP16: YOLO26_LARGE_512_VULKAN_FP16,
          QNN_FP16: YOLO26_LARGE_512_QNN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_LARGE_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_LARGE_640_COREML_FP16,
          VULKAN_FP16: YOLO26_LARGE_640_VULKAN_FP16,
          QNN_FP16: YOLO26_LARGE_640_QNN_FP16,
        }),
      }),
      /**
       * Extra Large scale YOLO26 object detection model. Maximum detection
       * performance.
       */
      XLARGE: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_XLARGE_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_XLARGE_384_COREML_FP16,
          VULKAN_FP16: YOLO26_XLARGE_384_VULKAN_FP16,
          QNN_FP16: YOLO26_XLARGE_384_QNN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_XLARGE_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_XLARGE_512_COREML_FP16,
          VULKAN_FP16: YOLO26_XLARGE_512_VULKAN_FP16,
          QNN_FP16: YOLO26_XLARGE_512_QNN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_XLARGE_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_XLARGE_640_COREML_FP16,
          VULKAN_FP16: YOLO26_XLARGE_640_VULKAN_FP16,
          QNN_FP16: YOLO26_XLARGE_640_QNN_FP16,
        }),
      }),
    }),
  },

  /**
   * Keypoint and pose detection models that estimate facial landmarks or human
   * body skeletal keypoints.
   */
  keypointDetection: {
    /**
     * MediaPipe BlazeFace (256×256 back camera) face detection and 6-point facial
     * landmark locator (eyes, nose, mouth, ears, see
     * {@link BLAZEFACE_LANDMARKS}).
     */
    BLAZEFACE: variants({
      XNNPACK_FP32: BLAZEFACE_XNNPACK_FP32,
      VULKAN_FP16: BLAZEFACE_VULKAN_FP16,
    }),
    /**
     * MediaPipe BlazeFace Short (128×128) for selfies and close-up faces.
     * Returns the same six {@link BLAZEFACE_LANDMARKS} as BLAZEFACE.
     */
    BLAZEFACE_SHORT: variants({
      XNNPACK_FP32: BLAZEFACE_SHORT_XNNPACK_FP32,
    }),
    /**
     * MediaPipe Face Mesh: a dense 468-point 3-D mesh (see
     * {@link FACEMESH_LANDMARKS}) and a face-presence score, regressed from a
     * 192x192 crop of one face. It does not search an image for faces — feed
     * it the crop of a detector such as `BLAZEFACE`. Its landmarks carry a
     * `z`, and its box is the hull of the mesh rather than a detection.
     */
    FACEMESH: variants({
      XNNPACK_FP32: FACEMESH_XNNPACK_FP32,
      COREML_FP16: FACEMESH_COREML_FP16,
    }),
    /**
     * YOLO26 human pose estimation model predicting 17 COCO body keypoints (see
     * {@link COCO_LANDMARKS}). Available across 384x384, 512x512, and 640x640
     * resolutions.
     */
    YOLO26_POSE: family({
      SIZE_384: variants({
        XNNPACK_INT8: YOLO26_POSE_384_XNNPACK_INT8,
        COREML_FP16: YOLO26_POSE_384_COREML_FP16,
        VULKAN_FP16: YOLO26_POSE_384_VULKAN_FP16,
      }),
      SIZE_512: variants({
        XNNPACK_INT8: YOLO26_POSE_512_XNNPACK_INT8,
        COREML_FP16: YOLO26_POSE_512_COREML_FP16,
        VULKAN_FP16: YOLO26_POSE_512_VULKAN_FP16,
      }),
      SIZE_640: variants({
        XNNPACK_INT8: YOLO26_POSE_640_XNNPACK_INT8,
        COREML_FP16: YOLO26_POSE_640_COREML_FP16,
        VULKAN_FP16: YOLO26_POSE_640_VULKAN_FP16,
      }),
    }),
    /**
     * RF-DETR (Roboflow Detection Transformer) pose keypoint detector
     * predicting 17 COCO body keypoints (see {@link COCO_LANDMARKS}).
     */
    RFDETR_KEYPOINT: variants(
      {
        XNNPACK_INT8: RFDETR_KEYPOINT_XNNPACK_INT8,
        COREML_FP16: RFDETR_KEYPOINT_COREML_FP16,
        VULKAN_FP16: RFDETR_KEYPOINT_VULKAN_FP16,
      },
      { ios: 'COREML_FP16' }
    ),
  },

  /**
   * Instance segmentation models predicting both bounding boxes and
   * fine-grained pixel masks per object instance.
   */
  instanceSegmentation: {
    /**
     * Fast Segment Anything Model (FastSAM) for promptable or global object
     * instance mask segmentation. Available in Small (S) and Extra Large (X)
     * variants.
     */
    FASTSAM: {
      /**
       * FastSAM Small - lightweight instance segmenter for mobile.
       */
      S: variants({
        XNNPACK_INT8: FASTSAM_S_XNNPACK_INT8,
        COREML_FP16: FASTSAM_S_COREML_FP16,
        VULKAN_FP16: FASTSAM_S_VULKAN_FP16,
      }),
      /**
       * FastSAM Extra Large - high-accuracy instance segmenter.
       */
      X: variants({
        XNNPACK_INT8: FASTSAM_X_XNNPACK_INT8,
        COREML_FP16: FASTSAM_X_COREML_FP16,
        VULKAN_FP16: FASTSAM_X_VULKAN_FP16,
      }),
    },
    /**
     * RF-DETR (Roboflow Detection Transformer) Nano instance segmentation model
     * predicting COCO class masks and bounding boxes (see
     * {@link COCO_CLASSES}).
     */
    RFDETR_NANO: variants({
      XNNPACK_INT8: RFDETR_NANO_SEG_XNNPACK_INT8,
      COREML_FP16: RFDETR_NANO_SEG_COREML_FP16,
      VULKAN_FP16: RFDETR_NANO_SEG_VULKAN_FP16,
    }),
    /**
     * YOLO26 instance segmentation models predicting COCO class instance masks
     * and bounding boxes (see {@link COCO_CLASSES_YOLO}). Available across
     * multiple sizes (NANO, SMALL, MEDIUM, LARGE, XLARGE) and resolutions
     * (384x384, 512x512, 640x640).
     */
    YOLO26: family({
      /**
       * Nano scale YOLO26 instance segmentation model. High speed, ultra low
       * latency mask generation.
       */
      NANO: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_NANO_SEG_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_NANO_SEG_384_COREML_FP16,
          VULKAN_FP16: YOLO26_NANO_SEG_384_VULKAN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_NANO_SEG_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_NANO_SEG_512_COREML_FP16,
          VULKAN_FP16: YOLO26_NANO_SEG_512_VULKAN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_NANO_SEG_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_NANO_SEG_640_COREML_FP16,
          VULKAN_FP16: YOLO26_NANO_SEG_640_VULKAN_FP16,
        }),
      }),
      /**
       * Small scale YOLO26 instance segmentation model. Balanced latency and
       * mask accuracy.
       */
      SMALL: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_SMALL_SEG_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_SMALL_SEG_384_COREML_FP16,
          VULKAN_FP16: YOLO26_SMALL_SEG_384_VULKAN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_SMALL_SEG_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_SMALL_SEG_512_COREML_FP16,
          VULKAN_FP16: YOLO26_SMALL_SEG_512_VULKAN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_SMALL_SEG_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_SMALL_SEG_640_COREML_FP16,
          VULKAN_FP16: YOLO26_SMALL_SEG_640_VULKAN_FP16,
        }),
      }),
      /**
       * Medium scale YOLO26 instance segmentation model. Higher mask boundary
       * precision for complex multi-object scenes.
       */
      MEDIUM: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_MEDIUM_SEG_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_MEDIUM_SEG_384_COREML_FP16,
          VULKAN_FP16: YOLO26_MEDIUM_SEG_384_VULKAN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_MEDIUM_SEG_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_MEDIUM_SEG_512_COREML_FP16,
          VULKAN_FP16: YOLO26_MEDIUM_SEG_512_VULKAN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_MEDIUM_SEG_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_MEDIUM_SEG_640_COREML_FP16,
          VULKAN_FP16: YOLO26_MEDIUM_SEG_640_VULKAN_FP16,
        }),
      }),
      /**
       * Large scale YOLO26 instance segmentation model. High accuracy instance
       * segmentation variant for demanding visual pipelines.
       */
      LARGE: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_LARGE_SEG_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_LARGE_SEG_384_COREML_FP16,
          VULKAN_FP16: YOLO26_LARGE_SEG_384_VULKAN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_LARGE_SEG_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_LARGE_SEG_512_COREML_FP16,
          VULKAN_FP16: YOLO26_LARGE_SEG_512_VULKAN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_LARGE_SEG_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_LARGE_SEG_640_COREML_FP16,
          VULKAN_FP16: YOLO26_LARGE_SEG_640_VULKAN_FP16,
        }),
      }),
      /**
       * Extra Large scale YOLO26 instance segmentation model. Maximum instance
       * segmentation and mask delineation performance.
       */
      XLARGE: family({
        SIZE_384: variants({
          XNNPACK_INT8: YOLO26_XLARGE_SEG_384_XNNPACK_INT8,
          COREML_FP16: YOLO26_XLARGE_SEG_384_COREML_FP16,
          VULKAN_FP16: YOLO26_XLARGE_SEG_384_VULKAN_FP16,
        }),
        SIZE_512: variants({
          XNNPACK_INT8: YOLO26_XLARGE_SEG_512_XNNPACK_INT8,
          COREML_FP16: YOLO26_XLARGE_SEG_512_COREML_FP16,
          VULKAN_FP16: YOLO26_XLARGE_SEG_512_VULKAN_FP16,
        }),
        SIZE_640: variants({
          XNNPACK_INT8: YOLO26_XLARGE_SEG_640_XNNPACK_INT8,
          COREML_FP16: YOLO26_XLARGE_SEG_640_COREML_FP16,
          VULKAN_FP16: YOLO26_XLARGE_SEG_640_VULKAN_FP16,
        }),
      }),
    }),
  },

  /**
   * Voice Activity Detection (VAD) models detecting speech vs non-speech
   * intervals in real-time audio streams.
   */
  voiceActivityDetection: {
    /**
     * Feedforward Sequential Memory Network (FSMN) Voice Activity Detection
     * model. Extremely lightweight model evaluating continuous speech
     * probability chunks for live mic streaming and STT preprocessing.
     */
    FSMN_VAD: variants({
      XNNPACK_FP32: FSMN_VAD_XNNPACK_FP32,
    }),
  },

  /**
   * Automatic Speech Recognition (ASR) / Speech-to-Text models.
   */
  speechToText: {
    /**
     * OpenAI Whisper automatic speech recognition model family with integrated
     * Voice Activity Detection. Includes multilingual and English-only (`EN`)
     * variants across model sizes (`TINY`, `BASE`, `SMALL`).
     */
    // Every size defaults to Core ML over MLX on iOS: 2.5-3.1x faster end to
    // end on an iPhone 16, a third of the peak memory (MLX bf16 at `SMALL` does
    // not load at all), and more accurate on the same clip. Reach for MLX_INT8
    // explicitly if you want the GPU path.
    WHISPER: {
      /**
       * Multilingual Whisper Tiny model. Supporting 99+ languages. High speed
       * speech recognition.
       */
      TINY: variants(
        {
          XNNPACK_INT8: WHISPER_TINY_XNNPACK_INT8,
          COREML_FP16: WHISPER_TINY_COREML_FP16,
          MLX_BF16: WHISPER_TINY_MLX_BF16,
          MLX_INT8: WHISPER_TINY_MLX_INT8,
          VULKAN_FP16: WHISPER_TINY_VULKAN_FP16,
          VULKAN_INT8: WHISPER_TINY_VULKAN_INT8,
          QNN_FP16: WHISPER_TINY_QNN_FP16,
          QNN_INT8: WHISPER_TINY_QNN_INT8,
        },
        // Core ML over MLX, see the note on WHISPER.
        { ios: 'COREML_FP16' }
      ),
      /**
       * Multilingual Whisper Base model. Higher accuracy across supported
       * languages.
       */
      BASE: variants(
        {
          XNNPACK_INT8: WHISPER_BASE_XNNPACK_INT8,
          COREML_FP16: WHISPER_BASE_COREML_FP16,
          MLX_BF16: WHISPER_BASE_MLX_BF16,
          MLX_INT8: WHISPER_BASE_MLX_INT8,
          VULKAN_FP16: WHISPER_BASE_VULKAN_FP16,
          VULKAN_INT8: WHISPER_BASE_VULKAN_INT8,
          QNN_FP16: WHISPER_BASE_QNN_FP16,
          QNN_INT8: WHISPER_BASE_QNN_INT8,
        },
        // Core ML over MLX, see the note on WHISPER.
        { ios: 'COREML_FP16' }
      ),
      /**
       * Multilingual Whisper Small model. Best accuracy for complex
       * multi-language audio.
       */
      SMALL: variants(
        {
          XNNPACK_INT8: WHISPER_SMALL_XNNPACK_INT8,
          COREML_FP16: WHISPER_SMALL_COREML_FP16,
          MLX_INT8: WHISPER_SMALL_MLX_INT8,
          VULKAN_FP16: WHISPER_SMALL_VULKAN_FP16,
          VULKAN_INT8: WHISPER_SMALL_VULKAN_INT8,
          QNN_FP16: WHISPER_SMALL_QNN_FP16,
          QNN_INT8: WHISPER_SMALL_QNN_INT8,
        },
        // Core ML over MLX, see the note on WHISPER.
        { ios: 'COREML_FP16' }
      ),
      /** English-only optimized Whisper models (`TINY`, `BASE`, `SMALL`). */
      // XNNPACK ships int8 only. Greedy-decoding 250 LibriSpeech test-clean
      // clips (31 min, ~4600 words) through this pipeline, int8 moves tiny.en
      // 6.08% -> 7.77% WER, base.en 4.84% -> 5.20% and small.en 3.42% -> 3.38%
      // against fp32, while halving the download and running 1.55x (base.en)
      // and 1.68x (small.en) faster on an S26 Ultra.
      EN: {
        /**
         * English-only Whisper Tiny model. Fast and compact for English STT.
         */
        TINY: variants(
          {
            XNNPACK_INT8: WHISPER_TINY_EN_XNNPACK_INT8,
            COREML_FP16: WHISPER_TINY_EN_COREML_FP16,
            MLX_BF16: WHISPER_TINY_EN_MLX_BF16,
            MLX_INT8: WHISPER_TINY_EN_MLX_INT8,
            VULKAN_FP16: WHISPER_TINY_EN_VULKAN_FP16,
            VULKAN_INT8: WHISPER_TINY_EN_VULKAN_INT8,
            QNN_FP16: WHISPER_TINY_EN_QNN_FP16,
            QNN_INT8: WHISPER_TINY_EN_QNN_INT8,
          },
          // Core ML over MLX, see the note on WHISPER.
          { ios: 'COREML_FP16' }
        ),
        /**
         * English-only Whisper Base model. High accuracy English speech
         * recognition.
         */
        BASE: variants(
          {
            XNNPACK_INT8: WHISPER_BASE_EN_XNNPACK_INT8,
            COREML_FP16: WHISPER_BASE_EN_COREML_FP16,
            MLX_BF16: WHISPER_BASE_EN_MLX_BF16,
            MLX_INT8: WHISPER_BASE_EN_MLX_INT8,
            VULKAN_FP16: WHISPER_BASE_EN_VULKAN_FP16,
            VULKAN_INT8: WHISPER_BASE_EN_VULKAN_INT8,
            QNN_FP16: WHISPER_BASE_EN_QNN_FP16,
            QNN_INT8: WHISPER_BASE_EN_QNN_INT8,
          },
          // Core ML over MLX, see the note on WHISPER.
          { ios: 'COREML_FP16' }
        ),
        /**
         * English-only Whisper Small model. Superior accuracy for English
         * transcription.
         */
        SMALL: variants(
          {
            XNNPACK_INT8: WHISPER_SMALL_EN_XNNPACK_INT8,
            COREML_FP16: WHISPER_SMALL_EN_COREML_FP16,
            MLX_INT8: WHISPER_SMALL_EN_MLX_INT8,
            VULKAN_FP16: WHISPER_SMALL_EN_VULKAN_FP16,
            VULKAN_INT8: WHISPER_SMALL_EN_VULKAN_INT8,
            QNN_FP16: WHISPER_SMALL_EN_QNN_FP16,
            QNN_INT8: WHISPER_SMALL_EN_QNN_INT8,
          },
          // Core ML over MLX, see the note on WHISPER.
          { ios: 'COREML_FP16' }
        ),
      },
    },

    /**
     * Qwen3-ASR speech recognition with integrated Voice Activity Detection.
     * Detects the spoken language automatically across 30 languages, or
     * transcribes in a language you pass.
     */
    QWEN3_ASR: family({
      /** Qwen3-ASR 0.6B: a 0.18B audio encoder in front of a Qwen3-0.6B decoder. */
      SIZE_0_6B: variants({
        /** Audio tower on Core ML, decoder on MLX: needs both backends linked. */
        MLX_COREML_INT4: QWEN3_ASR_0_6B_MLX_COREML_INT4,
        XNNPACK_8DA4W: QWEN3_ASR_0_6B_XNNPACK_8DA4W,
      }),
    }),

    /**
     * Cohere Transcribe speech recognition with integrated Voice Activity
     * Detection and word timestamps, in 14 languages.
     */
    COHERE_TRANSCRIBE: family({
      /** Cohere Transcribe 2.0 nano (450M); 8-bit decoder, 4-bit encoder. */
      NANO: variants(
        {
          /** Encoder on the Hexagon NPU, 16-bit activations and 4-bit weights. */
          QNN_A16W4: COHERE_TRANSCRIBE_NANO_QNN_A16W4,
          /** Encoder on the GPU. */
          VULKAN_8DA4W: COHERE_TRANSCRIBE_NANO_VULKAN_8DA4W,
          /** Encoder on the GPU in fp16 with 4-bit weights. */
          MLX_4W: COHERE_TRANSCRIBE_NANO_MLX_4W,
          XNNPACK_8DA4W: COHERE_TRANSCRIBE_NANO_XNNPACK_8DA4W,
        },
        // No QNN file for Hexagon v69: its NPU lacks the 16-bit matmul.
        QNN_HTP_ARCH === 'v69' ? { android: 'VULKAN_8DA4W' } : undefined
      ),
    }),
  },

  /**
   * Standalone text tokenizers for preprocessing strings into token ID arrays.
   */
  tokenizer: {
    /** WordPiece tokenizer URL for the `all-MiniLM-L6-v2` embedding model. */
    ALL_MINILM_L6_V2: ALL_MINILM_L6_V2_TOKENIZER,
  },

  /**
   * Generative Large Language Models (LLMs) for instruction following, chat,
   * text generation, and reasoning.
   */
  llm: {
    /** OpenBMB MiniCPM5 2B chat model with an 8K context window. */
    MINICPM5_2B: variants({
      XNNPACK_8DA4W: MINICPM5_2B_XNNPACK_8DA4W,
      MLX_INT4: MINICPM5_2B_MLX_INT4,
    }),
    /**
     * Liquid AI LFM 2.5 1.2B general-purpose hybrid language model. Built on
     * the Liquid Foundation Model architecture for low memory bandwidth usage,
     * and high-throughput token generation. Delivers strong general-purpose
     * reasoning, instruction following, and fast multi-turn conversational chat
     * on mobile devices.
     */
    LFM2_5_1_2B: variants({
      XNNPACK_8DA4W: LFM2_5_1_2B_XNNPACK_8DA4W,
      MLX_INT4: LFM2_5_1_2B_MLX_INT4,
    }),
    /**
     * Liquid AI LFM 2.5 2.6B hybrid language model post-trained for instruction
     * following and agentic workloads.
     */
    LFM2_5_2_6B: variants({
      XNNPACK_8DA4W: LFM2_5_2_6B_XNNPACK_8DA4W,
      MLX_INT4: LFM2_5_2_6B_MLX_INT4,
    }),
    /**
     * Liquid AI LFM 2.5 350M ultra-compact hybrid language model. Optimized for
     * minimal memory footprint and sub-second first-token response times. Ideal
     * for lightweight text completion, fast intent classification, query
     * routing, and low-latency chat on resource-constrained edge hardware.
     */
    LFM2_5_350M: variants({
      XNNPACK_8DA4W: LFM2_5_350M_XNNPACK_8DA4W,
      MLX_INT4: LFM2_5_350M_MLX_INT4,
    }),
    /**
     * Liquid AI LFM 2.5 VL 450M lightweight multimodal vision-language model.
     * Combines Liquid hybrid language modeling with visual token embeddings for
     * real-time on-device visual question answering (VQA), image description,
     * UI element inspection, and low-latency multimodal conversational agents.
     */
    LFM2_5_VL_450M: variants({
      XNNPACK_8DA4W: LFM2_5_VL_450M_XNNPACK_8DA4W,
      MLX_INT4: LFM2_5_VL_450M_MLX_INT4,
      VULKAN_8DA4W: LFM2_5_VL_450M_VULKAN_8DA4W,
    }),
    /**
     * Liquid AI LFM 2.5 VL 1.6B high-capacity vision-language model. Provides
     * fine-grained visual scene understanding, document/chart interpretation,
     * detailed image captioning, and multi-turn visual dialogue with higher
     * precision and reasoning fidelity than the 450M variant.
     */
    LFM2_5_VL_1_6B: variants({
      XNNPACK_8DA4W: LFM2_5_VL_1_6B_XNNPACK_8DA4W,
      VULKAN_8DA4W: LFM2_5_VL_1_6B_VULKAN_8DA4W,
      MLX_INT4: LFM2_5_VL_1_6B_MLX_INT4,
      MLX_INT8: LFM2_5_VL_1_6B_MLX_INT8,
    }),
    /**
     * Liquid AI LFM 3 1.7B hybrid language model (gated short convolutions,
     * sliding-window and global attention). Post-trained for agentic use, tool
     * calling and structured output, with an 8K on-device context.
     */
    LFM3_1_7B: variants({
      XNNPACK_8DA4W: LFM3_1_7B_XNNPACK_8DA4W,
      MLX_INT4: LFM3_1_7B_MLX_INT4,
      MLX_INT8: LFM3_1_7B_MLX_INT8,
    }),
    /**
     * Liquid AI LFM 3 VL 2B vision-language model on the LFM 3 backbone with a
     * hybrid convolution/attention vision encoder. Image description, visual
     * question answering, document and UI understanding.
     */
    LFM3_VL_2B: variants({
      XNNPACK_8DA4W: LFM3_VL_2B_XNNPACK_8DA4W,
      MLX_INT4: LFM3_VL_2B_MLX_INT4,
      MLX_INT8: LFM3_VL_2B_MLX_INT8,
    }),
    /**
     * Liquid AI LFM 3 Audio 2B speech-understanding model on the LFM 3
     * backbone with a causal audio encoder (16 kHz, up to 30 s per encoder
     * call). Exported for audio in, text out: transcription (system prompt
     * `Perform ASR in English.`), speech translation and spoken questions.
     */
    LFM3_AUDIO_2B: variants({
      XNNPACK_8DA4W: LFM3_AUDIO_2B_XNNPACK_8DA4W,
      MLX_INT4: LFM3_AUDIO_2B_MLX_INT4,
      MLX_INT8: LFM3_AUDIO_2B_MLX_INT8,
    }),
    /**
     * Bielik v3 1.5B bilingual Polish & English language model, developed by
     * SpeakLeash. Fine-tuned on curated Polish corpora and instruction datasets
     * for native Polish cultural nuance, grammar accuracy, idioms, and
     * high-fidelity bidirectional Polish-English translation.
     */
    BIELIK_V3_1_5B: variants({
      XNNPACK_8DA4W: BIELIK_V3_1_5B_XNNPACK_8DA4W,
    }),
    /**
     * Meta Llama 3.2 1B lightweight instruction-tuned multilingual model.
     * Features Grouped-Query Attention (GQA) and SpinQuant quantization for
     * compact memory utilization and high throughput. Well suited for on-device
     * text summarization, prompt rewriting, and lightweight conversational
     * assistance.
     */
    LLAMA3_2_1B: variants({
      XNNPACK_SPINQUANT: LLAMA3_2_1B_SPINQUANT,
      MLX_INT4: LLAMA3_2_1B_MLX_INT4,
    }),
    /**
     * Meta Llama 3.2 3B instruction-tuned multilingual language model. Delivers
     * strong instruction adherence, multi-turn reasoning, and high-quality
     * content creation across 8+ core languages while maintaining a compact
     * on-device memory profile.
     */
    LLAMA3_2_3B: variants({
      XNNPACK_SPINQUANT: LLAMA3_2_3B_SPINQUANT,
      MLX_INT4: LLAMA3_2_3B_MLX_INT4,
    }),
    /**
     * Hugging Face SmolLM2 135M ultra-compact language model. Engineered for
     * micro-memory footprints, instant token generation, text classification,
     * and background processing on low-power devices.
     */
    SMOLLM2_135M: variants({
      XNNPACK_8DA8W: SMOLLM2_135M_8DA8W,
      MLX_INT8: SMOLLM2_135M_MLX_INT8,
    }),
    /**
     * Hugging Face SmolLM2 360M compact instruction-tuned model. Provides a
     * practical balance between fast mobile generation speed and conversational
     * coherence, ideal for lightweight on-device assistants, text
     * simplification, and structured data extraction.
     */
    SMOLLM2_360M: variants({
      XNNPACK_8DA8W: SMOLLM2_360M_8DA8W,
      MLX_INT8: SMOLLM2_360M_MLX_INT8,
    }),
    /**
     * Hugging Face SmolLM2 1.7B language model trained on curated educational,
     * synthetic, and web data. Delivers competitive reasoning, creative text
     * generation, and general knowledge Q&A performance approaching larger
     * 2B-3B models while maintaining fast on-device inference.
     */
    SMOLLM2_1_7B: variants({
      XNNPACK_8DA8W: SMOLLM2_1_7B_8DA8W,
      MLX_INT8: SMOLLM2_1_7B_MLX_INT8,
    }),
    /**
     * Hammer 2.1 0.5B specialized function-calling model. Fine-tuned
     * specifically for agentic tool use, structured JSON extraction, and
     * single/multi-tool invocation with ultra-low latency for real-time mobile
     * tool calling flows.
     */
    HAMMER2_1_0_5B: variants({
      XNNPACK_8DA4W: HAMMER2_1_0_5B_XNNPACK_8DA4W,
      MLX_INT4: HAMMER2_1_0_5B_MLX_INT4,
    }),
    /**
     * Hammer 2.1 1.5B function-calling language model. Optimized for multi-tool
     * agentic workflows, API parameter schema validation, and structured JSON
     * output generation on edge devices.
     */
    HAMMER2_1_1_5B: variants({
      XNNPACK_8DA4W: HAMMER2_1_1_5B_XNNPACK_8DA4W,
      MLX_INT4: HAMMER2_1_1_5B_MLX_INT4,
    }),
    /**
     * Hammer 2.1 3B high-capacity function-calling model. Provides top-tier
     * tool selection precision, multi-turn tool calling, error recovery, and
     * strict compliance with complex TypeScript/JSON schema specifications in
     * autonomous mobile agent pipelines.
     */
    HAMMER2_1_3B: variants({
      XNNPACK_8DA4W: HAMMER2_1_3B_XNNPACK_8DA4W,
      MLX_INT4: HAMMER2_1_3B_MLX_INT4,
    }),
    /**
     * Microsoft Phi-4 Mini 3.8B high-density reasoning model. Trained on
     * synthetic textbook-grade datasets for state-of-the-art on-device STEM
     * problem solving, complex mathematical reasoning, multi-step code
     * synthesis, and structured analytical tasks.
     */
    PHI4_MINI: variants({
      XNNPACK_8DA4W: PHI4_MINI_XNNPACK_8DA4W,
      MLX_INT4: PHI4_MINI_MLX_INT4,
    }),
    /**
     * Alibaba Qwen 2.5 0.5B ultra-lightweight multilingual model. Trained on
     * 18T tokens supporting 29+ languages; optimized for near-instant response
     * times, basic instruction following, multilingual translation, and
     * lightweight conversational assistants on mobile devices.
     */
    QWEN2_5_0_5B: variants({
      XNNPACK_8DA4W: QWEN2_5_0_5B_XNNPACK_8DA4W,
      MLX_INT4: QWEN2_5_0_5B_MLX_INT4,
    }),
    /**
     * Alibaba Qwen 2.5 1.5B multilingual instruction model. Combines broad
     * multilingual comprehension across 29+ languages with strong coding and
     * math capabilities, well suited for interactive chat, summarization, and
     * cross-lingual translation.
     */
    QWEN2_5_1_5B: variants({
      XNNPACK_8DA4W: QWEN2_5_1_5B_XNNPACK_8DA4W,
      MLX_INT4: QWEN2_5_1_5B_MLX_INT4,
    }),
    /**
     * Alibaba Qwen 2.5 3B high-capability multilingual model. Delivers strong
     * reasoning, coding, mathematics, and multilingual fluency across 29+
     * languages for in-depth text generation and complex multi-turn dialogue.
     */
    QWEN2_5_3B: variants({
      XNNPACK_8DA4W: QWEN2_5_3B_XNNPACK_8DA4W,
      MLX_INT4: QWEN2_5_3B_MLX_INT4,
    }),
    /**
     * Alibaba Qwen 3 0.6B next-generation compact language model. Features
     * updated architectural optimizations for reduced latency, enhanced
     * multilingual token representation, and efficient conversational
     * turn-taking on mobile devices.
     */
    QWEN3_0_6B: variants({
      XNNPACK_8DA4W: QWEN3_0_6B_XNNPACK_8DA4W,
      MLX_INT8: QWEN3_0_6B_MLX_INT8,
    }),
    /**
     * Alibaba Qwen 3 1.7B next-generation multilingual language model. Balances
     * high reasoning capability, general knowledge retrieval, coding
     * proficiency, and conversational fluidity across multiple languages.
     */
    QWEN3_1_7B: variants({
      XNNPACK_8DA4W: QWEN3_1_7B_XNNPACK_8DA4W,
      MLX_INT4: QWEN3_1_7B_MLX_INT4,
    }),
    /**
     * Alibaba Qwen 3 4B high-capacity generative model. Delivers advanced
     * multi-step reasoning, comprehensive world knowledge, complex coding
     * capabilities, and top-tier multilingual performance for demanding
     * on-device AI applications.
     */
    QWEN3_4B: variants({
      XNNPACK_8DA4W: QWEN3_4B_XNNPACK_8DA4W,
      MLX_INT4: QWEN3_4B_MLX_INT4,
    }),
    /**
     * Google Gemma 4 E2B generative language model. Built on Google's Gemini
     * research and architecture innovations, offering high-fidelity instruction
     * following, creative text generation, and reasoning efficiency optimized
     * for mobile deployment.
     */
    GEMMA4_E2B: variants({
      XNNPACK_8DA4W: GEMMA4_E2B_XNNPACK_8DA4W,
      VULKAN_8DA4W: GEMMA4_E2B_VULKAN_8DA4W,
      MLX_INT4: GEMMA4_E2B_MLX_INT4,
    }),
    /**
     * Google Gemma 4 E2B multimodal (omni) language model supporting text, image,
     * and audio inputs.
     */
    GEMMA4_OMNI_E2B: variants({
      XNNPACK_8DA4W: GEMMA4_OMNI_E2B_XNNPACK_8DA4W,
      VULKAN_8DA4W: GEMMA4_OMNI_E2B_VULKAN_8DA4W,
      MLX_INT4: GEMMA4_OMNI_E2B_MLX_INT4,
    }),
  },
  /**
   * Text embedding models mapping sentences and documents into dense vector
   * representations for semantic search and RAG.
   */
  textEmbeddings: {
    /**
     * Compact 384-dimensional sentence transformer mapping text to a dense
     * vector space. Optimized for fast, general-purpose semantic search,
     * sentence similarity, and clustering.
     */
    ALL_MINILM_L6_V2: variants(
      {
        XNNPACK_INT8: ALL_MINILM_L6_V2_XNNPACK_INT8,
        COREML_INT8: ALL_MINILM_L6_V2_COREML_INT8,
        COREML_FP16: ALL_MINILM_L6_V2_COREML_FP16,
        VULKAN_FP16: ALL_MINILM_L6_V2_VULKAN_FP16,
      },
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export:
      // faster on both Adreno (S26) and Mali (S10).
      { android: 'XNNPACK_INT8' }
    ),
    /**
     * High-quality 768-dimensional sentence transformer model based on MPNet.
     * Provides higher quality semantic embeddings compared to MiniLM.
     */
    ALL_MPNET_BASE_V2: variants(
      {
        XNNPACK_INT8: ALL_MPNET_BASE_V2_XNNPACK_INT8,
        XNNPACK_8DA4W: ALL_MPNET_BASE_V2_XNNPACK_8DA4W,
        VULKAN_FP16: ALL_MPNET_BASE_V2_VULKAN_FP16,
        VULKAN_INT8: ALL_MPNET_BASE_V2_VULKAN_INT8,
      },
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export:
      // faster on both Adreno (S26) and Mali (S10).
      { android: 'XNNPACK_INT8' }
    ),
    /**
     * 384-dimensional sentence transformer fine-tuned specifically for semantic
     * QA matching using cosine similarity.
     */
    MULTI_QA_MINILM_L6_COS_V1: variants(
      {
        XNNPACK_INT8: MULTI_QA_MINILM_L6_COS_V1_XNNPACK_INT8,
        COREML_INT8: MULTI_QA_MINILM_L6_COS_V1_COREML_INT8,
        COREML_FP16: MULTI_QA_MINILM_L6_COS_V1_COREML_FP16,
        VULKAN_FP16: MULTI_QA_MINILM_L6_COS_V1_VULKAN_FP16,
      },
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export:
      // faster on both Adreno (S26) and Mali (S10).
      { android: 'XNNPACK_INT8' }
    ),
    /**
     * 768-dimensional sentence transformer fine-tuned specifically for
     * question-answering matching using dot product distance.
     */
    MULTI_QA_MPNET_BASE_DOT_V1: variants(
      {
        XNNPACK_INT8: MULTI_QA_MPNET_BASE_DOT_V1_XNNPACK_INT8,
        XNNPACK_8DA4W: MULTI_QA_MPNET_BASE_DOT_V1_XNNPACK_8DA4W,
        VULKAN_FP16: MULTI_QA_MPNET_BASE_DOT_V1_VULKAN_FP16,
        VULKAN_INT8: MULTI_QA_MPNET_BASE_DOT_V1_VULKAN_INT8,
      },
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export:
      // faster on both Adreno (S26) and Mali (S10).
      { android: 'XNNPACK_INT8' }
    ),
    /**
     * 384-dimensional sentence transformer supporting 50+ languages for
     * cross-lingual semantic similarity.
     */
    PARAPHRASE_MULTILINGUAL_MINILM_L12_V2: variants(
      {
        XNNPACK_8DA4W: PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_EMBEDDINGS,
        COREML_INT8: PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_COREML_INT8,
        COREML_FP16: PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_COREML_FP16,
        VULKAN_FP16: PARAPHRASE_MULTILINGUAL_MINILM_L12_V2_VULKAN_FP16,
      },
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export:
      // faster on both Adreno (S26) and Mali (S10).
      { android: 'XNNPACK_8DA4W' }
    ),
    /**
     * Multilingual sentence transformer supporting 50+ languages, based on
     * distilled Universal Sentence Encoder (512-dim output).
     */
    DISTILUSE_BASE_MULTILINGUAL_CASED_V2: variants(
      {
        XNNPACK_8DA4W: DISTILUSE_BASE_MULTILINGUAL_CASED_V2_EMBEDDINGS,
        COREML_INT8: DISTILUSE_BASE_MULTILINGUAL_CASED_V2_COREML_INT8,
        COREML_FP16: DISTILUSE_BASE_MULTILINGUAL_CASED_V2_COREML_FP16,
        MLX_INT8: DISTILUSE_BASE_MULTILINGUAL_CASED_V2_MLX_INT8,
        VULKAN_FP16: DISTILUSE_BASE_MULTILINGUAL_CASED_V2_VULKAN_FP16,
      },
      // The one Core ML/MLX pair that does not go Core ML's way: on an
      // iPhone 16, warm, MLX int8 embeds in 3.46 ms against Core ML fp16's
      // 3.96, at half the download and no first-use compile, and the two match
      // the XNNPACK reference equally well.
      { ios: 'MLX_INT8' }
    ),
    /**
     * CLIP text encoder (ViT-B/32) mapping text queries into a 512-dimensional
     * joint text-image embedding space. Used in combination with
     * `imageEmbeddings.CLIP_VIT_BASE_PATCH32` for zero-shot text-to-image
     * search.
     */
    CLIP_VIT_BASE_PATCH32_TEXT: variants(
      {
        XNNPACK_INT8: CLIP_VIT_BASE_PATCH32_TEXT_XNNPACK_INT8,
        COREML_INT8: CLIP_VIT_BASE_PATCH32_TEXT_COREML_INT8,
        COREML_FP16: CLIP_VIT_BASE_PATCH32_TEXT_COREML_FP16,
        VULKAN_FP16: CLIP_VIT_BASE_PATCH32_TEXT_VULKAN_FP16,
      },
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export:
      // faster on both Adreno (S26) and Mali (S10).
      { android: 'XNNPACK_INT8' }
    ),
    /**
     * Liquid AI LFM 2.5 350M parameter embedding model for asymmetric search
     * and retrieval tasks. Prompts queries with `query: ` (the default) and
     * passages with `document: ` via {@link TextEmbedder.embed}.
     */
    LFM2_5_EMBEDDING_350M: variants({
      XNNPACK_8DA4W: LFM2_5_EMBEDDING_350M_EMBEDDINGS,
      MLX_INT4: LFM2_5_EMBEDDING_350M_MLX_INT4,
    }),
  },

  /**
   * Late-interaction (ColBERT) retrieval models, which embed a text as one
   * vector per token and score relevance with {@link ColbertEmbedder.maxSim}. Use with
   * {@link createColbertEmbedder} or {@link useColbertEmbedder}.
   */
  colbertEmbeddings: {
    /**
     * Liquid AI LFM 2.5 350M ColBERT model: 128-dimensional token vectors,
     * multilingual (11 languages), 32-token queries and documents of up to 512
     * tokens.
     */
    LFM2_5_COLBERT_350M: variants({
      XNNPACK_8DA4W: LFM2_5_COLBERT_350M_XNNPACK_8DA4W,
      MLX_INT4: LFM2_5_COLBERT_350M_MLX_INT4,
    }),
  },

  /**
   * Decision models score the possible answers to a question in one pass.
   * Use {@link useDecisionMaker} or {@link createD1DecisionMaker} to choose
   * a label, answer a yes-or-no question or rate an input on an ordered scale.
   */
  decisionMaking: {
    /**
     * Liquid AI D1 Omni 600M accepts text, one image or up to 30 seconds of audio.
     * Both media inputs support optional text context. D1 returns probabilities
     * for each label or rating level, or the probability of `true` for a boolean.
     */
    D1_OMNI_600M: variants({
      XNNPACK_8DA8W: D1_OMNI_600M_XNNPACK_8DA8W,
      QNN_XNNPACK_8DA8W: D1_OMNI_600M_QNN_XNNPACK_8DA8W,
      MLX_COREML_XNNPACK_INT8: D1_OMNI_600M_MLX_COREML_XNNPACK_INT8,
    }),
  },

  /**
   * Multimodal embedding models used with {@link createGemmaEmbedder} or
   * {@link useGemmaEmbedder}.
   */
  gemmaEmbeddings: {
    /** One normalized 768-dimensional vector per text, image, audio, or mixed prompt. */
    EMBEDDINGGEMMA_2: variants({
      MLX_COREML_INT8: EMBEDDINGGEMMA_2_MLX_COREML_INT8,
      MLX_XNNPACK_INT8: EMBEDDINGGEMMA_2_MLX_XNNPACK_INT8,
      XNNPACK_8DA4W: EMBEDDINGGEMMA_2_XNNPACK_8DA4W,
    }),
  },

  /**
   * Models that find and label personally identifiable information (PII) —
   * names, emails, phone numbers, addresses, and the like — in free text, so it
   * can be redacted or handled with care.
   */
  privacyFilter: {
    /**
     * OpenAI-style detector covering 8 common PII types (name, email, phone,
     * address, and similar). Compact label space, best for general redaction.
     */
    OPENAI: variants({
      XNNPACK_8DA4W: PRIVACY_FILTER_OPENAI_XNNPACK_8DA4W,
      MLX_INT4: PRIVACY_FILTER_OPENAI_MLX_INT4,
    }),
    /**
     * Nemotron-based detector covering 55 fine-grained PII types. Larger label
     * space for stricter compliance-oriented redaction.
     */
    NEMOTRON: variants({
      XNNPACK_8DA4W: PRIVACY_FILTER_NEMOTRON_XNNPACK_8DA4W,
      MLX_INT8: PRIVACY_FILTER_NEMOTRON_MLX_INT8,
    }),
  },

  /**
   * Machine translation models. Opus-MT models each translate one language
   * pair, a sentence at a time; versorMT and the LLMs translate between any two
   * of their languages.
   */
  translation: {
    /** Opus-MT English to German. */
    OPUS_MT_EN_DE: variants({ XNNPACK_INT8: OPUS_MT_EN_DE_XNNPACK_INT8 }),
    /** Opus-MT German to English. */
    OPUS_MT_DE_EN: variants({ XNNPACK_INT8: OPUS_MT_DE_EN_XNNPACK_INT8 }),
    /** Opus-MT English to Spanish. */
    OPUS_MT_EN_ES: variants({ XNNPACK_INT8: OPUS_MT_EN_ES_XNNPACK_INT8 }),
    /** Opus-MT Spanish to English. */
    OPUS_MT_ES_EN: variants({ XNNPACK_INT8: OPUS_MT_ES_EN_XNNPACK_INT8 }),
    /** Opus-MT English to French. */
    OPUS_MT_EN_FR: variants({ XNNPACK_INT8: OPUS_MT_EN_FR_XNNPACK_INT8 }),
    /** Opus-MT French to English. */
    OPUS_MT_FR_EN: variants({ XNNPACK_INT8: OPUS_MT_FR_EN_XNNPACK_INT8 }),
    /** versorMT-EU10: any two of its 10 European languages with one 45M-parameter model. */
    VERSORMT_EU10: variants({
      XNNPACK_INT8: VERSORMT_EU10_XNNPACK_INT8,
      MLX_INT8: VERSORMT_EU10_MLX_INT8,
    }),
    /** EuroLLM 1.7B Instruct: any two of its 35 languages with one model. */
    EUROLLM_1_7B: variants({
      XNNPACK_8DA8W: EUROLLM_1_7B_XNNPACK_8DA8W,
      MLX_INT8: EUROLLM_1_7B_MLX_INT8,
    }),
    /** Hy-MT2 1.8B: any two of its 38 languages and dialects with one model. */
    HY_MT2_1_8B: variants({
      XNNPACK_8DA4W: HY_MT2_1_8B_XNNPACK_8DA4W,
      MLX_INT8: HY_MT2_1_8B_MLX_INT8,
    }),
  },

  /**
   * Image feature extraction and vision embedding models.
   */
  imageEmbeddings: {
    /**
     * CLIP vision encoder (ViT-B/32) mapping images into a 512-dimensional
     * shared text-image space. Used for zero-shot visual classification and
     * cross-modal image search.
     */
    CLIP_VIT_BASE_PATCH32: variants(
      {
        XNNPACK_INT8: CLIP_VIT_BASE_PATCH32_IMAGE_XNNPACK_INT8,
        COREML_FP16: CLIP_VIT_BASE_PATCH32_IMAGE_COREML_FP16,
        MLX_INT8: CLIP_VIT_BASE_PATCH32_IMAGE_MLX_INT8,
        VULKAN_FP16: CLIP_VIT_BASE_PATCH32_IMAGE_VULKAN_FP16,
      },
      // Core ML over MLX: 3.5 ms against 14.1 on an iPhone 16, the widest
      // margin of any pair that ships both.
      // XNNPACK over Vulkan on Android since the ExecuTorch 1.6 re-export
      // (S26 and S10).
      { ios: 'COREML_FP16', android: 'XNNPACK_INT8' }
    ),
  },

  /**
   * Generative text-to-image synthesis models.
   */
  textToImage: {
    /**
     * Ultra-fast SDXS (Stable Diffusion eXtreme Speed) 512x512 text-to-image
     * generation model based on DreamShaper. Generates high-quality images from
     * text prompts in real time.
     */
    SDXS_512_DREAMSHAPER: variants({
      XNNPACK_INT8: SDXS_512_DREAMSHAPER_XNNPACK_INT8,
      COREML_FP16: SDXS_512_DREAMSHAPER_COREML_FP16,
      VULKAN_FP16: SDXS_512_DREAMSHAPER_VULKAN_FP16,
    }),
  },

  /**
   * Text-to-Speech (TTS) models that synthesize audio waveforms from input
   * text.
   */
  textToSpeech: {
    /**
     * Supertonic 3 multilingual flow-matching Text-to-Speech model. Delivers
     * natural, highly expressive speech synthesis with configurable speaker
     * voice presets (see {@link SUPERTONIC_DEFAULT_VOICE_NAMES}).
     */
    SUPERTONIC: variants(
      {
        XNNPACK_INT8: SUPERTONIC_3_XNNPACK_INT8,
        MLX_FP32: SUPERTONIC_3_MLX_FP32,
        VULKAN_FP16: SUPERTONIC_3_VULKAN_FP16,
      },
      // On an S26 Ultra (Adreno 840) Vulkan fp16 is ~2x slower than XNNPACK
      // int8 end to end: 169/404/936 ms against 77/204/440 ms for 2/7/13 s
      // of audio (5 steps).
      { android: 'XNNPACK_INT8' }
    ),

    /**
     * Kokoro — a lightweight phoneme-driven Text-to-Speech model. Each language
     * entry bundles the matching model weights, grapheme-to-phoneme assets and
     * the voices available for that language, nested per backend.
     */
    // The Core ML builds are the registry's only fp32 Core ML exports, which
    // keeps them off the fp16-only Neural Engine, and they still default on
    // iOS: the duration predictor runs 14-21x faster warm than the XNNPACK one
    // on an iPhone 16. The cost is a one-time ~13s compile on first use, cached
    // across launches; reach for `XNNPACK_FP32` explicitly to avoid it.
    KOKORO: {
      EN_US: variants({
        XNNPACK_FP32: KOKORO_EN_US_XNNPACK_FP32,
        COREML_FP32: KOKORO_EN_US_COREML_FP32,
      }),
      EN_GB: variants({
        XNNPACK_FP32: KOKORO_EN_GB_XNNPACK_FP32,
        COREML_FP32: KOKORO_EN_GB_COREML_FP32,
      }),
      ES: variants({
        XNNPACK_FP32: KOKORO_ES_XNNPACK_FP32,
        COREML_FP32: KOKORO_ES_COREML_FP32,
      }),
      FR: variants({
        XNNPACK_FP32: KOKORO_FR_XNNPACK_FP32,
        COREML_FP32: KOKORO_FR_COREML_FP32,
      }),
      IT: variants({
        XNNPACK_FP32: KOKORO_IT_XNNPACK_FP32,
        COREML_FP32: KOKORO_IT_COREML_FP32,
      }),
      PT: variants({
        XNNPACK_FP32: KOKORO_PT_XNNPACK_FP32,
        COREML_FP32: KOKORO_PT_COREML_FP32,
      }),
      HI: variants({
        XNNPACK_FP32: KOKORO_HI_XNNPACK_FP32,
        COREML_FP32: KOKORO_HI_COREML_FP32,
      }),
      PL: variants({
        XNNPACK_FP32: KOKORO_PL_XNNPACK_FP32,
        COREML_FP32: KOKORO_PL_COREML_FP32,
      }),
      DE: variants({
        XNNPACK_FP32: KOKORO_DE_XNNPACK_FP32,
        COREML_FP32: KOKORO_DE_COREML_FP32,
      }),
      ZH: variants({
        XNNPACK_FP32: KOKORO_ZH_XNNPACK_FP32,
        COREML_FP32: KOKORO_ZH_COREML_FP32,
      }),
    },

    /**
     * Reverb — multilingual Text-to-Speech that speaks in the voice of any
     * 1-20 s recording, given its transcript, in 7 languages. Ships three
     * preset voices (see {@link REVERB_DEFAULT_VOICE_NAMES}).
     */
    // int8 leads on iOS: within ~20% of fp16's speed in the app at 260 MB
    // less. All decode with the fp16 codec (the int8 Core ML one holds ~600 MB
    // more on the GPU); INT4 encodes with int4 (40 MB smaller), the rest with
    // int8. XNNPACK is the fallback on both platforms.
    REVERB: variants(
      {
        MLX_COREML_INT8: REVERB_MLX_COREML_INT8,
        MLX_COREML_FP16: REVERB_MLX_COREML_FP16,
        MLX_COREML_INT4: REVERB_MLX_COREML_INT4,
        QNN_VULKAN_INT4: REVERB_QNN_VULKAN_INT4,
        VULKAN_INT4: REVERB_VULKAN_INT4,
        XNNPACK_8DA8W: REVERB_XNNPACK_8DA8W,
      },
      // On an S26 Ultra (Adreno 840) Vulkan int4 is the slowest: 783/2000 ms to
      // first audio for 3/33 s of speech, against 485/1600 ms on XNNPACK and
      // 334/864 ms on QNN.
      { android: ['QNN_VULKAN_INT4', 'XNNPACK_8DA8W'] }
    ),
  },

  /**
   * Optical Character Recognition models — a text detector paired with a text
   * recognizer, run as one two-stage pipeline.
   */
  ocr: {
    /**
     * PP-OCRv6 small — DBNet detector plus an SVTR recognizer, one model for
     * every language.
     *
     * On Android, `VULKAN` is the faster choice.
     */
    PADDLE: {
      /**
       * PP-OCRv6 Small multilingual OCR model.
       */
      PPOCRV6_SMALL: variants({
        XNNPACK: PPOCRV6_SMALL_XNNPACK_INT8,
        COREML: PPOCRV6_SMALL_COREML_INT8,
        VULKAN: PPOCRV6_SMALL_VULKAN_FP16,
      }),
    },
  },
};
