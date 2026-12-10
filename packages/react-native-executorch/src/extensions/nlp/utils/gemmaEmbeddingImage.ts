import { RnExecuTorchError } from '../../../core/error';
import type { Tensor } from '../../../core/tensor';
import type { ImageBuffer } from '../../cv/image';
import {
  createImagePreprocessor,
  type ImagePreprocessorOptions,
} from '../../cv/utils/imagePreprocessor';

const patchSize = 16;
const sideMultiple = 3 * patchSize;
const pixelBudget = 630 * patchSize ** 2;
export const GEMMA_RGB_ELEMENTS = pixelBudget * 3;
const imageOptions: ImagePreprocessorOptions = {
  resizeMode: 'stretch',
  interpolation: 'cubic',
  normalizeOpts: { alpha: 1 / 255, beta: 0 },
};

/**
 * Resize within Gemma's patch budget and copy the RGB pixels into the PTE input.
 * @param input Decoded image.
 * @param tPixels Padded RGB input tensor.
 * @param tSize Resized height and width input tensor.
 */
export function resizeGemmaImage(input: ImageBuffer, tPixels: Tensor, tSize: Tensor): void {
  'worklet';
  const { width, height } = input;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw RnExecuTorchError('INVALID_ARGUMENT', 'Gemma image has invalid dimensions.');
  }
  const scale = Math.sqrt(pixelBudget / (width * height));
  let targetWidth = Math.floor((scale * width) / sideMultiple) * sideMultiple;
  let targetHeight = Math.floor((scale * height) / sideMultiple) * sideMultiple;
  const maxSide = pixelBudget / sideMultiple;
  if (targetWidth === 0) {
    targetWidth = sideMultiple;
    targetHeight = Math.min(Math.floor(height / width) * sideMultiple, maxSide);
  } else if (targetHeight === 0) {
    targetWidth = Math.min(Math.floor(width / height) * sideMultiple, maxSide);
    targetHeight = sideMultiple;
  }

  const preprocessor = createImagePreprocessor(imageOptions, [3, targetHeight, targetWidth]);
  try {
    const tImage = preprocessor.process(input);
    const pixels = new Float32Array(tPixels.numel);
    tImage.getData(pixels.subarray(0, tImage.numel));
    tPixels.setData(pixels);
    tSize.setData(Int32Array.of(targetHeight, targetWidth));
  } finally {
    preprocessor.dispose();
  }
}
