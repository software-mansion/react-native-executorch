import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { tensor } from '../../../core/tensor';
import type { ImageBuffer } from '../../cv/image';
import { FORMAT_CHANNELS, FORMAT_CONVERSION, cvtColor, resize } from '../../cv/ops/image';

const patchSize = 16;
const sideMultiple = 3 * patchSize;
const patchBudget = 630;
export const GEMMA_PATCH_WIDTH = patchSize * patchSize * 3;

/**
 * Resize to the vision encoder's patch budget and pack RGB patches in row-major order.
 * @param input Decoded image in HWC layout.
 * @returns Rescaled RGB patches and their padded coordinates.
 */
export function prepareGemmaImage(input: ImageBuffer) {
  'worklet';
  const scope = createResourceScope();
  try {
    const { width, height, format, data } = input;
    const channels = FORMAT_CHANNELS[format];
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      !channels ||
      data.length !== width * height * channels
    ) {
      throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma image has invalid dimensions or data.');
    }
    const scale = Math.sqrt((patchBudget * patchSize ** 2) / (width * height));
    let targetWidth = Math.floor((scale * width) / sideMultiple) * sideMultiple;
    let targetHeight = Math.floor((scale * height) / sideMultiple) * sideMultiple;
    const maxSide = (patchBudget / 9) * sideMultiple;
    if (targetWidth === 0) {
      targetWidth = sideMultiple;
      targetHeight = Math.min(Math.floor(height / width) * sideMultiple, maxSide);
    } else if (targetHeight === 0) {
      targetWidth = Math.min(Math.floor(width / height) * sideMultiple, maxSide);
      targetHeight = sideMultiple;
    }

    const tInput = scope.track(tensor('uint8', [height, width, channels], data));
    const tResized = scope.track(tensor('uint8', [targetHeight, targetWidth, channels]));
    resize(tInput, tResized, { mode: 'stretch', interpolation: 'cubic' });
    const rgb = new Uint8Array(targetHeight * targetWidth * 3);
    const conversion = FORMAT_CONVERSION[format].rgb;
    if (conversion) {
      const tRgb = scope.track(tensor('uint8', [targetHeight, targetWidth, 3]));
      cvtColor(tResized, tRgb, conversion).getData(rgb);
    } else {
      tResized.getData(rgb);
    }

    const patches = new Float32Array(patchBudget * GEMMA_PATCH_WIDTH);
    const positions = new BigInt64Array(patchBudget * 2);
    positions.fill(-1n);
    let patch = 0;
    for (let y = 0; y < targetHeight / patchSize; y++) {
      for (let x = 0; x < targetWidth / patchSize; x++, patch++) {
        positions[2 * patch] = BigInt(x);
        positions[2 * patch + 1] = BigInt(y);
        for (let row = 0; row < patchSize; row++) {
          const start = ((y * patchSize + row) * targetWidth + x * patchSize) * 3;
          const destination = patch * GEMMA_PATCH_WIDTH + row * patchSize * 3;
          for (let i = 0; i < patchSize * 3; i++) {
            patches[destination + i] = rgb[start + i]! / 255;
          }
        }
      }
    }
    return { patches, positions };
  } finally {
    scope.dispose();
  }
}
