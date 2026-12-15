/**
 * Real inputs for the quality check, decoded on the host.
 *
 * The app has no image or audio decoder, so the collector serves raw bytes:
 * the photo center-cropped and resized to each vision frame as RGBA, and the
 * clips as 16 kHz float32 PCM. Sources and licenses: `quality-inputs/README.md`.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import jpeg from 'jpeg-js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'quality-inputs');

/**
 * Center-crops an RGBA image to a square and resizes it bilinearly.
 * @param src Decoded RGBA image.
 * @param size Output edge in pixels.
 * @returns `size * size * 4` bytes.
 */
export function squareResize(src, size) {
  const side = Math.min(src.width, src.height);
  const ox = (src.width - side) / 2;
  const oy = (src.height - side) / 2;
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const sy = Math.min(src.height - 1, Math.max(0, oy + ((y + 0.5) * side) / size - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < size; x++) {
      const sx = Math.min(src.width - 1, Math.max(0, ox + ((x + 0.5) * side) / size - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const fx = sx - x0;
      for (let c = 0; c < 4; c++) {
        const at = (px, py) => src.data[(py * src.width + px) * 4 + c];
        const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
        const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
        out[(y * size + x) * 4 + c] = Math.round(top * (1 - fy) + bottom * fy);
      }
    }
  }
  return out;
}

/**
 * Reads 16-bit PCM mono WAV samples as float32.
 * @param wav The file's bytes.
 * @returns Sample rate and samples in `[-1, 1]`.
 */
export function decodeWav(wav) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a WAV file');
  }
  let offset = 12;
  let format = null;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const length = wav.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = {
        channels: wav.readUInt16LE(body + 2),
        sampleRate: wav.readUInt32LE(body + 4),
        bits: wav.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (format?.channels !== 1 || format.bits !== 16) throw new Error('need 16-bit mono PCM');
      const samples = new Float32Array(length / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = wav.readInt16LE(body + i * 2) / 32768;
      return { sampleRate: format.sampleRate, samples };
    }
    offset = body + length + (length % 2);
  }
  throw new Error('WAV has no data chunk');
}

/** Peak level of the quiet copy of the speech clip. */
export const QUIET_PEAK = 0.004;

/**
 * Scales audio so its loudest sample has the given magnitude.
 * @param samples Audio in `[-1, 1]`.
 * @param peak Target peak.
 * @returns A scaled copy.
 */
export function scaleToPeak(samples, peak) {
  let max = 0;
  for (const value of samples) max = Math.max(max, Math.abs(value));
  return samples.map((value) => (max ? (value * peak) / max : 0));
}

let cache = null;

/**
 * Builds every served input once.
 * @returns Bytes keyed by the name the app requests.
 */
export function qualityInputs() {
  if (cache) return cache;
  const photo = jpeg.decode(readFileSync(join(DIR, 'photo.jpg')), { useTArray: true });
  const audio = (name) => {
    const { sampleRate, samples } = decodeWav(readFileSync(join(DIR, name)));
    if (sampleRate !== 16000) throw new Error(`${name} must be 16 kHz, is ${sampleRate}`);
    return samples;
  };
  const speech = audio('speech.wav');
  const f32 = (samples) => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  cache = new Map([
    ['photo-512.rgba', squareResize(photo, 512)],
    ['photo-640.rgba', squareResize(photo, 640)],
    ['speech-16k.f32', f32(speech)],
    ['speech-quiet-16k.f32', f32(scaleToPeak(speech, QUIET_PEAK))],
    ['librispeech-16k.f32', f32(audio('librispeech.wav'))],
    ['librispeech.json', readFileSync(join(DIR, 'librispeech.json'))],
  ]);
  return cache;
}
