import { constraint, f32, i32, i64, method, RangeDim } from '../../../core/schema';

const sequence = RangeDim(2, 1024);

export const gemmaEmbeddingSpec = {
  ...method(
    'forward',
    [i64(1, sequence), i32(1, sequence), f32(1, sequence, 512)],
    [f32(1, 768)],
    [
      constraint.equality(
        { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 1, dimIdx: 1 },
        { paramSide: 'input', tensorIdx: 2, dimIdx: 1 }
      ),
    ]
  ),
  ...method('encode_vision', [f32(1, 630, 768), i64(1, 630, 2)], [f32(1, 70, 512), i32(1, 70)]),
  ...method('encode_audio', [f32(1, 1120, 128), i32(1, 1120)], [f32(1, 280, 512), i32(1, 280)]),
};
