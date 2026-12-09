import { RnExecuTorchError } from '../../../core/error';

export const GEMMA_AUDIO_FRAMES = 1120;
export const GEMMA_MEL_BINS = 128;

const sampleRate = 16000;
const frameLength = 320;
const hopLength = 160;
const fftSize = 512;
const frequencyBins = fftSize / 2 + 1;
const melFloor = 0.001;

/**
 * Precompute the Gemma audio frontend's periodic Hann window and HTK filters.
 * @returns A worklet that converts mono PCM into padded log-mel features and a mask.
 */
export function createGemmaAudioPreprocessor() {
  const window = Float32Array.from(
    { length: frameLength },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frameLength)
  );
  const cosine = Float64Array.from({ length: fftSize / 2 }, (_, i) =>
    Math.cos((-2 * Math.PI * i) / fftSize)
  );
  const sine = Float64Array.from({ length: fftSize / 2 }, (_, i) =>
    Math.sin((-2 * Math.PI * i) / fftSize)
  );

  const bitReversed = Int32Array.from({ length: fftSize }, (_, index) => {
    let reversed = 0;
    for (let bit = fftSize / 2; bit >= 1; bit /= 2) {
      reversed += (index % 2) * bit;
      index = Math.floor(index / 2);
    }
    return reversed;
  });
  const melCenter = (bin: number) =>
    700 * (Math.pow(1 + sampleRate / 1400, bin / (GEMMA_MEL_BINS + 1)) - 1);

  const filters = Array.from({ length: GEMMA_MEL_BINS }, (_unused, bin) => {
    const left = melCenter(bin);
    const center = melCenter(bin + 1);
    const right = melCenter(bin + 2);
    const spacing = sampleRate / fftSize;
    const start = Math.ceil(left / spacing);
    const stop = Math.min(frequencyBins, Math.floor(right / spacing) + 1);
    const weights = Float64Array.from({ length: stop - start }, (_, i) => {
      const hz = (i + start) * spacing;
      return Math.max(0, Math.min((hz - left) / (center - left), (right - hz) / (right - center)));
    });
    return { start, weights };
  });

  return (samples: Float32Array) => {
    'worklet';
    // The feature extractor prepends half a window and checks the sample
    // immediately after each window when deciding which frames are valid.
    const frames = Math.ceil((samples.length - frameLength / 2) / hopLength);
    if (frames < 1 || frames > GEMMA_AUDIO_FRAMES) {
      throw RnExecuTorchError(
        'INVALID_ARGUMENT',
        'Gemma audio must contain 161 to 179360 samples of mono 16 kHz PCM.'
      );
    }
    const features = new Float32Array(GEMMA_AUDIO_FRAMES * GEMMA_MEL_BINS);
    const mask = new Int32Array(GEMMA_AUDIO_FRAMES);
    const real = new Float64Array(fftSize);
    const imaginary = new Float64Array(fftSize);
    const magnitudes = new Float64Array(frequencyBins);
    for (let frame = 0; frame < frames; frame++) {
      mask[frame] = 1;
      const offset = frame * hopLength - frameLength / 2;
      for (let i = 0; i < fftSize; i++) {
        const reversed = bitReversed[i]!;
        const sample = samples[offset + i] ?? 0;
        real[reversed] = i < frameLength ? Math.fround(sample * window[i]!) : 0;
        imaginary[reversed] = 0;
      }

      for (let size = 2; size <= fftSize; size *= 2) {
        const half = size / 2;
        for (let start = 0; start < fftSize; start += size) {
          for (let i = 0; i < half; i++) {
            const left = start + i;
            const right = left + half;
            const phase = (i * fftSize) / size;
            const c = cosine[phase]!;
            const s = sine[phase]!;
            const r = real[right]! * c - imaginary[right]! * s;
            const im = real[right]! * s + imaginary[right]! * c;
            real[right] = real[left]! - r;
            imaginary[right] = imaginary[left]! - im;
            real[left] = real[left]! + r;
            imaginary[left] = imaginary[left]! + im;
          }
        }
      }
      for (let i = 0; i < frequencyBins; i++) {
        magnitudes[i] = Math.sqrt(real[i]! * real[i]! + imaginary[i]! * imaginary[i]!);
      }
      for (let bin = 0; bin < GEMMA_MEL_BINS; bin++) {
        const { start, weights } = filters[bin]!;
        let sum = 0;
        for (let i = 0; i < weights.length; i++) sum += weights[i]! * magnitudes[start + i]!;
        features[frame * GEMMA_MEL_BINS + bin] = Math.log(sum + melFloor);
      }
    }
    return { features, mask };
  };
}
