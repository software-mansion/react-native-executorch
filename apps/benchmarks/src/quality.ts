/**
 * Output-quality check, run once per case outside the timed passes.
 *
 * The timing inputs in `src/inputs.ts` are synthetic on purpose, which also
 * means a transcript or a detection on them says nothing about whether a model
 * still works. So each driver may describe its output on real inputs here: a
 * public-domain photo and speech clip served by the collector
 * (`quality-inputs/`), plus the fixed texts the timing passes already use.
 *
 * A summary is small and model-agnostic (labels, boxes, a 16x16 thumbnail, an
 * embedding), so `scripts/compare-quality.mjs` can score two runs of the same
 * variant against each other, and a few kinds against a known reference.
 */

import type { cv } from 'react-native-executorch';

import { config } from './config';

type ImageBuffer = cv.ImageBuffer;

/**
 * Bump when an input or a summary's shape changes.
 *
 * 2 added the quiet speech copy and the LibriSpeech set to transcripts.
 */
export const QUALITY_SPEC_VERSION = 2;

/** What `quality-inputs/speech.wav` says, for scoring transcripts. */
export const SPEECH_REFERENCE =
  'And so my fellow Americans, ask not what your country can do for you, ask what you can do for your country.';

/** Paraphrase pair plus an unrelated sentence for the text embedders. */
export const EMBEDDING_TEXTS = {
  anchor: 'A woman is playing the guitar on stage.',
  paraphrase: 'A female musician performs with her guitar at a concert.',
  unrelated: 'Interest rates rose again after the central bank meeting.',
} as const;

/** ColBERT query with one relevant and one unrelated document. */
export const COLBERT_TEXTS = {
  query: 'Where does the model run?',
  relevant: 'The model runs directly on the phone, so no data is sent to a server.',
  unrelated: 'Bake the bread for forty minutes until the crust turns golden.',
} as const;

export interface QualityInputs {
  readonly photo512: ImageBuffer;
  readonly photo640: ImageBuffer;
  /** 16 kHz mono speech, normalized to `[-1, 1]`. */
  readonly speech: Float32Array;
  /** The same clip scaled to a peak of 0.004, as a quiet recording. */
  readonly speechQuiet: Float32Array;
  /** LibriSpeech utterances, 16 kHz, each with what it says. */
  readonly librispeech: readonly {
    readonly id: string;
    readonly text: string;
    readonly audio: Float32Array;
  }[];
}

/** A driver's description of its output. `kind` picks the comparison. */
export type QualitySummary = { readonly kind: string } & Record<string, unknown>;

let inputs: Promise<QualityInputs> | null = null;

async function fetchBytes(name: string): Promise<ArrayBuffer> {
  const response = await fetch(`${config.sink}/quality/${name}`);
  if (!response.ok) throw new Error(`quality input ${name}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

async function fetchInputs(): Promise<QualityInputs> {
  const image = async (size: number): Promise<ImageBuffer> => {
    const data = new Uint8Array(await fetchBytes(`photo-${size}.rgba`));
    if (data.length !== size * size * 4) throw new Error(`photo-${size}.rgba has the wrong size`);
    return { data, width: size, height: size, format: 'rgba', layout: 'hwc' };
  };
  const audio = (name: string) => fetchBytes(name).then((bytes) => new Float32Array(bytes));
  const [photo512, photo640, speech, speechQuiet, corpus, manifest] = await Promise.all([
    image(512),
    image(640),
    audio('speech-16k.f32'),
    audio('speech-quiet-16k.f32'),
    audio('librispeech-16k.f32'),
    fetchBytes('librispeech.json').then(
      (bytes) =>
        JSON.parse(new TextDecoder().decode(bytes)) as {
          id: string;
          start: number;
          length: number;
          text: string;
        }[]
    ),
  ]);
  // Copied out rather than viewed: a view with a byte offset can reach native
  // code as the whole buffer.
  const librispeech = manifest.map(({ id, start, length, text }) => ({
    id,
    text,
    audio: corpus.slice(start, start + length),
  }));
  return { photo512, photo640, speech, speechQuiet, librispeech };
}

/**
 * Fetches the real inputs once per run.
 * @returns The inputs.
 * @throws {Error} When there is no collector to serve them.
 */
export function qualityInputs(): Promise<QualityInputs> {
  if (!config.sink) return Promise.reject(new Error('no collector to serve quality inputs'));
  inputs ??= fetchInputs().catch((error) => {
    inputs = null;
    throw error;
  });
  return inputs;
}

const round = (value: number, digits: number): number => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

/**
 * Converts any box format to rounded `[xmin, ymin, xmax, ymax]`.
 * @param box A box as the task APIs return it.
 * @returns The corners in pixels, to one decimal.
 */
export function xyxy(box: any): number[] {
  let corners: number[];
  if (box.format === 'xywh') corners = [box.xmin, box.ymin, box.xmin + box.w, box.ymin + box.h];
  else if (box.format === 'cxcywh') {
    corners = [box.cx - box.w / 2, box.cy - box.h / 2, box.cx + box.w / 2, box.cy + box.h / 2];
  } else corners = [box.xmin, box.ymin, box.xmax, box.ymax];
  return corners.map((value) => round(value, 1));
}

/**
 * Keeps the most confident `limit` results.
 * @param items Results carrying a `confidence`.
 * @param limit How many to keep.
 * @returns The kept results, most confident first.
 */
export function top<T extends { confidence: number }>(items: readonly T[], limit = 20): T[] {
  return [...items].sort((a, b) => b.confidence - a.confidence).slice(0, limit);
}

/**
 * Average-pools an image to a small RGB thumbnail.
 * @param image Any image buffer. Gray images repeat their one channel.
 * @param size Thumbnail edge in pixels.
 * @returns `size * size * 3` integers in `[0, 255]`, row-major RGB.
 */
export function thumbnail(image: ImageBuffer, size = 16): number[] {
  const channels = image.data.length / (image.width * image.height);
  const out: number[] = [];
  for (let ty = 0; ty < size; ty++) {
    const y0 = Math.floor((ty * image.height) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * image.height) / size));
    for (let tx = 0; tx < size; tx++) {
      const x0 = Math.floor((tx * image.width) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * image.width) / size));
      const sum = [0, 0, 0];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * image.width + x) * channels;
          for (let c = 0; c < 3; c++) sum[c]! += image.data[i + Math.min(c, channels - 1)]!;
        }
      }
      const count = (y1 - y0) * (x1 - x0);
      for (let c = 0; c < 3; c++) out.push(Math.round(sum[c]! / count));
    }
  }
  return out;
}

/**
 * Keeps the normal quality summary compact. Approval runs also retain a
 * larger RGB preview for visual review and comparison.
 * @param image The generated image.
 * @returns The image summary.
 */
export function imageSummary(image: ImageBuffer): QualitySummary {
  return {
    kind: 'image',
    thumbnail: thumbnail(image),
    ...(config.qualityOnly ? { preview: thumbnail(image, 128) } : {}),
  };
}

/**
 * Average-pools a float map (depth) to a small grid.
 * @param data Row-major values.
 * @param width Map width.
 * @param height Map height.
 * @param size Grid edge.
 * @returns `size * size` values to four significant digits.
 */
export function poolMap(data: Float32Array, width: number, height: number, size = 16): number[] {
  const out: number[] = [];
  for (let ty = 0; ty < size; ty++) {
    const y0 = Math.floor((ty * height) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * height) / size));
    for (let tx = 0; tx < size; tx++) {
      const x0 = Math.floor((tx * width) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * width) / size));
      let sum = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += data[y * width + x]!;
      out.push(Number((sum / ((y1 - y0) * (x1 - x0))).toPrecision(4)));
    }
  }
  return out;
}

/**
 * Samples a semantic segmentation into a coarse label map.
 * @param buffer The colored RGBA mask the segmenter returns.
 * @param colormap Its label colors, or undefined for a single-logit model.
 * @param size Grid edge.
 * @returns Label names and a `size * size` grid of indices into them.
 */
export function labelMap(
  buffer: ImageBuffer,
  colormap: Record<string, readonly number[]> | undefined,
  size = 32
): { labels: string[]; map: number[] } {
  const channels = buffer.data.length / (buffer.width * buffer.height);
  const labels = colormap ? Object.keys(colormap) : ['background', 'foreground'];
  const byColor = new Map<string, number>();
  if (colormap) labels.forEach((label, index) => byColor.set(colormap[label]!.join(','), index));
  const map: number[] = [];
  for (let ty = 0; ty < size; ty++) {
    const y = Math.floor(((ty + 0.5) * buffer.height) / size);
    for (let tx = 0; tx < size; tx++) {
      const x = Math.floor(((tx + 0.5) * buffer.width) / size);
      const i = (y * buffer.width + x) * channels;
      if (!colormap) {
        map.push(buffer.data[i]! >= 128 ? 1 : 0);
        continue;
      }
      const pixel = Array.from(buffer.data.subarray(i, i + 4)).join(',');
      map.push(byColor.get(pixel) ?? -1);
    }
  }
  return { labels, map };
}

/**
 * Rounds an embedding for storage.
 * @param values The embedding.
 * @returns Its values to four decimals.
 */
export const vector = (values: ArrayLike<number>): number[] =>
  Array.from(values, (value) => round(value, 4));

/**
 * Cosine similarity of two vectors.
 * @param a One vector.
 * @param b The other, of the same length.
 * @returns The similarity, to four decimals.
 */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return round(dot / Math.sqrt(na * nb), 4);
}

/**
 * Length and loudness of synthesized speech.
 * @param chunks Audio chunks as a TTS generator yields them.
 * @returns Duration, RMS and whether any sample was not finite.
 */
export function audioSummary(chunks: { audio: Float32Array; sampleRate: number }[]) {
  let samples = 0;
  let squares = 0;
  let finite = true;
  for (const { audio } of chunks) {
    samples += audio.length;
    for (const value of audio) {
      if (!Number.isFinite(value)) finite = false;
      else squares += value * value;
    }
  }
  const sampleRate = chunks[0]?.sampleRate ?? 0;
  return {
    durationS: sampleRate ? round(samples / sampleRate, 3) : 0,
    rms: samples ? round(Math.sqrt(squares / samples), 4) : 0,
    finite,
  };
}
