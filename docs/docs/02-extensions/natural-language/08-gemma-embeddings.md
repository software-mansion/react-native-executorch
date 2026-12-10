<!-- cspell:ignore EmbeddingGemma -->

# EmbeddingGemma 2

EmbeddingGemma 2 maps text, images, audio, or an ordered combination of these inputs to one normalized 768-dimensional vector. It uses a single fused ExecuTorch program for the backbone and both media encoders.

Provide a fused `.pte` with `preprocess_vision` and `preprocess_audio` methods and the matching EmbeddingGemma 2 `tokenizer.json`. The imperative API takes local paths. The hook can also download the files. If you select native features individually, enable `tokenizer` and `imageEmbeddings` to include tokenization and image operations. Enable the backends used by your export.

```ts
import { createGemmaEmbedder, type cv } from 'react-native-executorch';

export async function embedPhoto(photo: cv.ImageBuffer) {
  const embedder = await createGemmaEmbedder({
    modelPath: '/local/path/gemma.pte',
    tokenizerPath: '/local/path/tokenizer.json',
  });

  try {
    return await embedder.embed([
      { kind: 'text', text: 'title: _ | text: ' },
      { kind: 'image', image: photo },
    ]);
  } finally {
    embedder.dispose();
  }
}
```

With React, pass the same configuration to `useGemmaEmbedder` and call `embed` once `isReady` is true. Text-only prompts can be passed as a string. RNE uses its standard image preprocessor to resize and normalize decoded pixels. The model packs vision patches and computes audio log-mel features. The embedder inserts model boundary tokens and packs media features in prompt order.

- Images use the existing RGB, RGBA, BGR, BGRA, or grayscale `ImageBuffer` format.
- Audio uses decoded mono 16 kHz PCM in a `Float32Array`, with samples in `[-1, 1]`. Each audio part can hold up to about 11.2 seconds.
- Video uses a `{ kind: 'video', frames: ImageBuffer[] }` part with preselected, decoded frames.
- The prompt can use up to 1,024 tokens, including inserted media tokens. Longer prompts raise `INVALID_ARGUMENT`.

Set `eagerLoadMethods: false` for a file-backed model to initialize each method on first use. Eager loading is the default.
