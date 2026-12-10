import { constraint, f32, i32, i64, method, RangeDim } from '../../../core/schema';

export const HIDDEN_SIZE = 512;
export const EMBEDDING_SIZE = 768;
export const MAX_SEQUENCE_LENGTH = 1024;
const L = RangeDim(2, MAX_SEQUENCE_LENGTH);

export const MIN_SAMPLES = 161; // Shortest PCM input that produces one valid frame.
export const MAX_SAMPLES = 179360; // The audio frontend holds 1,120 mel frames.

const VISION_INPUT = [f32(1, 630, 768), i64(1, 630, 2)];
const AUDIO_INPUT = [f32(1, 1120, 128), i32(1, 1120)];

const PATCH_SIZE = 16;
export const PIXEL_BUDGET = 630 * PATCH_SIZE ** 2; // The export has 630 patch slots.
export const SIDE_MULTIPLE = 3 * PATCH_SIZE; // Vision pools each 3×3 group of patches.
export const RGB_ELEMENTS = PIXEL_BUDGET * 3;

export const GEMMA_EMBEDDING_SPEC = {
  ...method(
    'forward',
    [i64(1, L), i32(1, L), f32(1, L, HIDDEN_SIZE)],
    [f32(1, EMBEDDING_SIZE)],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 2, dimIdx: 1 }
      ),
    ]
  ),
  ...method('preprocess_vision', [f32(1, RGB_ELEMENTS), i32(2)], VISION_INPUT),
  ...method('preprocess_audio', [f32(1, MAX_SAMPLES), i32(1)], AUDIO_INPUT),
  ...method('encode_vision', VISION_INPUT, [f32(1, 70, HIDDEN_SIZE), i32(1, 70)]),
  ...method('encode_audio', AUDIO_INPUT, [f32(1, 280, HIDDEN_SIZE), i32(1, 280)]),
};
