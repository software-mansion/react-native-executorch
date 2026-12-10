---
title: EmbeddingGemma 2
slug: /extensions/natural-language/gemma-embeddings
description: 'Create on-device multimodal embeddings from text, images, and audio with EmbeddingGemma 2 and React Native ExecuTorch.'
---

<!-- cspell:ignore EmbeddingGemma -->

# EmbeddingGemma 2

EmbeddingGemma 2 maps text, images, audio, or an ordered combination of these inputs to one normalized 768-dimensional vector. It uses a single fused ExecuTorch program for the backbone and both media encoders.

Use `models.gemmaEmbeddings.EMBEDDINGGEMMA_2.DEFAULT` to select an export for
the platform and enabled backends. You can also supply a fused `.pte` with
`preprocess_vision` and `preprocess_audio` methods and its matching
`tokenizer.json`. If you select native features individually, enable
`gemmaEmbeddings` to provision the model backends and image operations.

```ts
import { createGemmaEmbedder, download, models, type cv } from 'react-native-executorch';

export async function embedPhoto(photo: cv.ImageBuffer) {
  const config = await download(models.gemmaEmbeddings.EMBEDDINGGEMMA_2.DEFAULT);
  const embedder = await createGemmaEmbedder(config);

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

With React, pass the registry entry directly to `useGemmaEmbedder`. The hook downloads the files, and you can call `embed` once `isReady` is true. Text-only prompts can be passed as a string. RNE uses its standard image preprocessor to resize and normalize decoded pixels. The model packs vision patches and computes audio log-mel features. The embedder inserts model boundary tokens and packs media features in prompt order.

- Images use the existing RGB, RGBA, BGR, BGRA, or grayscale `ImageBuffer` format.
- Audio uses decoded mono 16 kHz PCM in a `Float32Array`, with samples in `[-1, 1]`. Each audio part can hold up to about 11.2 seconds.
- The prompt can use up to 1,024 tokens, including inserted media tokens. Longer prompts raise `INVALID_ARGUMENT`.
