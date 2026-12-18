/**
 * Deterministic synthetic inputs.
 *
 * Every input here is a pure function of its arguments, so two runs on the same
 * device feed byte-identical data to the models. That matters more than realism
 * for a regression harness: post-processing cost is input-dependent (an NMS pass
 * over 200 candidate boxes is not the same work as over 3), so a benchmark that
 * picked an image from the gallery would move for reasons that have nothing to
 * do with the change under test.
 *
 * The image is a structured scene rather than noise for the same reason. Pure
 * noise drives detectors into pathological candidate counts that are unlike any
 * real workload; a few solid blobs on a gradient produce a small, stable set of
 * detections.
 */

import type { cv } from 'react-native-executorch';

type ImageBuffer = cv.ImageBuffer;

/* eslint-disable no-bitwise -- the hash below is defined in terms of them */

/**
 * mulberry32 — small, fast, and identical across every JS engine.
 * @param seed The generator's starting state.
 * @returns A function yielding successive values in `[0, 1)`.
 */
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* eslint-enable no-bitwise */

interface Blob {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly rgb: readonly [number, number, number];
}

// Positions are fractions of the frame so the same scene renders at any size.
const BLOBS: readonly Blob[] = [
  { cx: 0.3, cy: 0.42, rx: 0.17, ry: 0.26, rgb: [210, 96, 72] },
  { cx: 0.66, cy: 0.6, rx: 0.13, ry: 0.19, rgb: [72, 140, 200] },
  { cx: 0.5, cy: 0.82, rx: 0.28, ry: 0.11, rgb: [96, 176, 108] },
];

/**
 * Builds an RGBA/HWC image buffer holding a fixed synthetic scene: a vertical
 * gradient, three solid ellipses, and a light deterministic dither so the image
 * is not perfectly flat.
 * @param width Frame width in pixels.
 * @param height Frame height in pixels.
 * @param seed Seed for the dither. Same seed and size means the same bytes.
 * @returns The image buffer, ready to pass to any vision task.
 */
export function syntheticImage(width: number, height: number, seed = 0x5eed): ImageBuffer {
  const data = new Uint8Array(width * height * 4);
  const random = prng(seed);

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;

      let r = 40 + 150 * v;
      let g = 60 + 120 * u;
      let b = 150 - 80 * v;

      for (const blob of BLOBS) {
        const dx = (u - blob.cx) / blob.rx;
        const dy = (v - blob.cy) / blob.ry;
        if (dx * dx + dy * dy <= 1) {
          [r, g, b] = blob.rgb;
          break;
        }
      }

      const dither = (random() - 0.5) * 12;
      const i = (y * width + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round(r + dither)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g + dither)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(b + dither)));
      data[i + 3] = 255;
    }
  }

  return { data, width, height, format: 'rgba', layout: 'hwc' };
}

/**
 * Builds a mono waveform alternating voice-like bursts with silence.
 *
 * Each burst is a glottal-style pulse train swept through three formant
 * resonances, with a band-limited noise component for the fricative energy a
 * pure harmonic stack lacks, under a syllable-rate envelope. It is not speech,
 * and no recognizer will transcribe meaning from it, but it carries enough of
 * speech's spectral shape for a voice-activity detector to open segments on the
 * bursts and close them on the gaps — which is what makes the VAD case exercise
 * its segmentation path rather than returning nothing.
 * @param seconds Waveform length in seconds.
 * @param sampleRate Samples per second.
 * @returns Float32 PCM samples normalized to `[-1, 1]`.
 */
export function syntheticWaveform(seconds: number, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  const random = prng(0xa11d10);

  // 0.7 s of burst followed by 0.3 s of near-silence, repeating.
  const periodSamples = sampleRate;
  const burstSamples = Math.round(0.7 * sampleRate);

  // Two-pole resonators, one per formant, driven by the pulse train and noise.
  const formants = [
    { hz: 700, bandwidth: 90, gain: 1.0 },
    { hz: 1220, bandwidth: 110, gain: 0.6 },
    { hz: 2600, bandwidth: 170, gain: 0.35 },
  ].map((formant) => {
    const r = Math.exp((-Math.PI * formant.bandwidth) / sampleRate);
    return {
      gain: formant.gain,
      a1: 2 * r * Math.cos((2 * Math.PI * formant.hz) / sampleRate),
      a2: -r * r,
      y1: 0,
      y2: 0,
    };
  });

  const pitchHz = 130;
  const samplesPerPulse = sampleRate / pitchHz;

  for (let i = 0; i < samples.length; i++) {
    const phaseInPeriod = i % periodSamples;

    if (phaseInPeriod >= burstSamples) {
      samples[i] = (random() - 0.5) * 0.002;
      // Let the resonators ring down rather than snapping to zero.
      for (const formant of formants) {
        const y = formant.a1 * formant.y1 + formant.a2 * formant.y2;
        formant.y2 = formant.y1;
        formant.y1 = y;
      }
      continue;
    }

    // Impulse train (voicing) plus aspiration noise, shaped by the formants.
    const sincePulse = phaseInPeriod % samplesPerPulse;
    const excitation = (sincePulse < 1 ? 1 : 0) + (random() - 0.5) * 0.35;

    let voiced = 0;
    for (const formant of formants) {
      const y = excitation + formant.a1 * formant.y1 + formant.a2 * formant.y2;
      formant.y2 = formant.y1;
      formant.y1 = y;
      voiced += formant.gain * y;
    }

    const envelope = 0.5 - 0.5 * Math.cos((2 * Math.PI * phaseInPeriod) / burstSamples);
    samples[i] = Math.max(-1, Math.min(1, 0.08 * envelope * voiced));
  }

  return samples;
}

/** Fixed prose used by the text pipelines. Long enough to fill a few chunks. */
export const SAMPLE_TEXT =
  'React Native ExecuTorch runs machine learning models directly on device, ' +
  'without sending user data to a server. The runtime loads a compiled program, ' +
  'resolves the delegates it was exported against, and executes it against ' +
  'pre-allocated tensors so that inference costs no allocations per frame.';

export const DECISION_INPUT = {
  type: 'choice',
  state: SAMPLE_TEXT,
  instructions: 'What is the main topic of this paragraph?',
  choices: { technology: '', sports: '', travel: '', other: 'Any other topic' },
} as const;

/**
 * One fixed paragraph per translation source language, the same text in each,
 * so every Opus-MT pair translates comparable work.
 */
/* cspell:disable */
export const TRANSLATION_TEXT: Readonly<Record<string, string>> = {
  en:
    'The runtime loads a compiled program and runs it on the phone. ' +
    'No user data leaves the device.',
  de:
    'Die Laufzeit lädt ein kompiliertes Programm und führt es auf dem Telefon aus. ' +
    'Keine Nutzerdaten verlassen das Gerät.',
  es:
    'El entorno de ejecución carga un programa compilado y lo ejecuta en el teléfono. ' +
    'Ningún dato del usuario sale del dispositivo.',
  fr:
    "L'environnement d'exécution charge un programme compilé et l'exécute sur le téléphone. " +
    "Aucune donnée de l'utilisateur ne quitte l'appareil.",
};
/* cspell:enable */

/** Fixed text seeded with the entity types a PII detector is expected to find. */
export const SAMPLE_PII_TEXT =
  'Please forward the signed contract to Dana Whitfield at dana.whitfield@example.com ' +
  'or call 555-0142 before Friday. The office is at 118 Ellis Street, Portland, and ' +
  'the account number on file is 4029 1183 5567 2210.';

/**
 * Version of the input set.
 *
 * Recorded in every report and checked by the comparator. Two devices are only
 * comparable if they fed the models the same bytes, and the cheapest way to
 * know that is to make a change here visible in the output: bump this whenever
 * any constant below, the scene, or the waveform changes.
 */
export const INPUT_SPEC_VERSION = 1;

/**
 * The two vision frames, built once and shared.
 *
 * They are pure data, and building a 640x640 scene costs more than most of the
 * inferences being measured, so materialising one per case would put scene
 * construction into the numbers.
 */
export const IMAGE_512 = syntheticImage(512, 512);

/** Fixed central 256x256 hole, covering one quarter of the 512x512 frame. */
export const INPAINTING_MASK: ImageBuffer & { readonly format: 'gray' } = (() => {
  const data = new Uint8Array(512 * 512);
  for (let y = 128; y < 384; y++) data.fill(255, y * 512 + 128, y * 512 + 384);
  return { data, width: 512, height: 512, format: 'gray', layout: 'hwc' };
})();
export const IMAGE_640 = syntheticImage(640, 640);

/** Fixed text for the text-to-speech pipelines. Long enough to span chunks. */
export const TTS_TEXT =
  'On device inference keeps user data on the phone. The runtime loads a ' +
  'compiled program and executes it against pre-allocated tensors.';

/** Fixed prompt for SDXS, with a fixed seed so the denoiser path is identical. */
export const SDXS_PROMPT = 'a small wooden sailboat on a calm lake at sunrise';
export const SDXS_SEED = 12345;

/**
 * Fixed prompt for the LLM cases. Short on purpose: prefill scales with prompt
 * length, and a long prompt would bury the decode rate the number is about.
 */
export const LLM_PROMPT = 'List three uses for a paperclip.';

const LLM_FILLER =
  'The harbor town woke slowly under a pale sky. Fishing boats rocked against the pier ' +
  'while gulls argued over scraps, and the baker on the corner pulled the first loaves ' +
  'from a brick oven older than anyone could remember. Down the street a schoolteacher ' +
  'unlocked her classroom, opened the windows to the salt air, and wrote the date on the ' +
  'board before the children arrived.';

/**
 * A user message of about the given number of words, for the prefill and
 * memory passes. Plain prose repeated: prefill cost depends on the token count,
 * not on what the tokens say.
 * @param words Target word count.
 * @returns The message.
 */
export function llmLongPrompt(words: number): string {
  const filler = LLM_FILLER.split(' ');
  const body = Array.from({ length: words }, (_, i) => filler[i % filler.length]).join(' ');
  return `${body}\n\nSummarize the text above in one sentence.`;
}

/**
 * Tokens every LLM case decodes, with EOS ignored.
 *
 * Pinned because generation length is otherwise a property of the model and its
 * quantisation, not of the runtime: a wall-clock figure over a token count that
 * differs per model, and between two runs of the same model, compares nothing.
 * Divide the pipeline median by this to get milliseconds per token.
 */
export const LLM_MAX_NEW_TOKENS = 64;
