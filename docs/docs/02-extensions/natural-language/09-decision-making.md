---
title: Decision making
slug: /extensions/natural-language/decision-making
description: 'Use LiquidAI D1 Omni to choose a label, evaluate a statement or score an image, audio clip or text on device.'
---

<!-- cspell:ignore LiquidAI -->

# Decision making

D1 Omni scores a single question over text, an image or an audio clip. You supply
the possible answers. The model returns probabilities without generating text.

Enable `decisionMaking` if you select native features individually. Supply the
multimodal XNNPACK program and its matching `tokenizer.json`. Both
`encode_vision` and `encode_audio` must be present in the program, even when
you plan to ask text questions. Each request runs only the encoder it needs.

```ts
import { createD1DecisionMaker, type D1DecisionModel, type cv } from 'react-native-executorch';

export async function inspectPhoto(config: D1DecisionModel, image: cv.ImageBuffer) {
  const decisionMaker = await createD1DecisionMaker(config);

  try {
    return await decisionMaker.decide({
      image,
      type: 'choice',
      instructions: 'Which room is pictured?',
      choices: { kitchen: '', bedroom: '', other: 'Any other room' },
    });
  } finally {
    decisionMaker.dispose();
  }
}
```

For repeated decisions, reuse the task until you finish or call
`useDecisionMaker(config)` in a React component. Wait for `isReady` before
calling `decide`. The hook handles downloads and cleanup.

## Inputs

- Pass a string as `state` for text. You can also include it as context with one image or audio clip.
- Pass a decoded `cv.ImageBuffer` as `image`. The task converts it to RGB and stretches it to 256 × 256 pixels.
- Pass a `Float32Array` as `audio` containing mono 16 kHz PCM in the range [-1, 1]. The task accepts up to 30 seconds, pads clips shorter than half a second with silence and rejects empty or oversized clips.

The export fits 887 tokens. An image uses 64 positions. Audio uses roughly
one position per 80 ms, leaving 512 positions for text at 30 seconds. Long
instructions and option descriptions are truncated. The remaining space holds
the beginning of the text state.

## Results

- `choice` takes 2 to 32 labels mapped to descriptions. Use an empty description for a self-explanatory label. The result includes the winning `label`, its `confidence` and the full `probabilities` map.
- `boolean` returns a `value` and the `probability` of true, even when the answer is false.
- `score` takes 2 to 10 ordered `levels`. The `score` is the probability-weighted average of their zero-based indices. It can be fractional.

D1 applies checkpoint temperature calibration to text questions only. Evaluate
confidence thresholds on examples from your application.
