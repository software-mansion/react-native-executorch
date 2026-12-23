---
title: Decision Making
slug: /extensions/decision-making
description: 'Choose a label, answer a yes-or-no question or rate text, images and audio on device in React Native with D1 Omni.'
keywords: [react native, decision making, classification, d1 omni, multimodal, on-device ai]
---

<!-- cspell:ignore LiquidAI xnnpack -->

# Decision Making

A decision model answers a question using the options you give it. For example, a voice assistant can route “Make the screen brighter” to a brightness control and “Turn the sound up” to a volume control. [D1 Omni](https://huggingface.co/LiquidAI/d1-omni-600M) scores all the options in one pass and returns a probability for each one.

## Quick Start

The [`useDecisionMaker`](../../06-api-reference/functions/useDecisionMaker.md) hook downloads the [model and tokenizer](#available-models), loads them and releases both assets on unmount. The `DEFAULT` preset selects a program for the current device.

```tsx
import { Button, Text } from 'react-native';
import { models, useDecisionMaker } from 'react-native-executorch';

function CommandRouter() {
  const decisionMaker = useDecisionMaker(models.decisionMaking.D1_OMNI_600M.DEFAULT);

  if (decisionMaker.error) {
    return <Text>{decisionMaker.error.message}</Text>;
  }

  const routeCommand = async () => {
    if (!decisionMaker.decide) return;

    const result = await decisionMaker.decide({
      type: 'choice',
      state: 'Make the screen brighter.',
      instructions: 'Which setting should change?',
      choices: {
        brightness: 'Screen brightness',
        volume: 'Speaker volume',
        other: 'Neither setting applies',
      },
    });

    console.log(result.label, result.confidence);
  };

  return <Button title="Route command" disabled={!decisionMaker.isReady} onPress={routeCommand} />;
}
```

Include an option like `other` when a request might fall outside your labels. The model always picks one of the supplied choices.

## Output Format

The `type` of the question determines which fields TypeScript exposes on the result.

| Type      | Input                                                                              | Result                                                                                                                    |
| --------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `choice`  | `choices` maps 2–32 labels to descriptions. Use `''` for a self-explanatory label. | `label` is the winning key, `confidence` is its probability and `probabilities` maps every key to its probability.        |
| `boolean` | A yes-or-no question in `instructions`.                                            | `value` is the answer. `probability` always refers to `true`, even when `value` is `false`.                               |
| `score`   | `levels` lists 2–10 descriptions in ascending order.                               | `probabilities` follows the order of the levels. `score` is the probability-weighted average of their zero-based indices. |

For example, three levels give a score between 0 and 2. If their probabilities are `[0.1, 0.3, 0.6]`, the score is `1.5`.

D1 applies temperature calibration to text questions only. Test confidence thresholds separately for each input type.

## Multimodal Inputs

Use `state` for text. You can also send one image or one audio clip and optionally include `state` as context. The same decision maker handles all three inputs. Only the encoder needed for the current request runs.

### Images

Pass a decoded `cv.ImageBuffer`. D1 converts it to RGB and stretches it to 256 × 256 pixels.

```typescript
const result = await decisionMaker.decide({
  type: 'boolean',
  image,
  state: 'The listing describes a room with a desk.',
  instructions: 'Is the advertised desk visible?',
});

console.log(result.value, result.probability);
```

### Audio

Pass mono 16 kHz PCM samples as a `Float32Array` with values in `[-1, 1]`. D1 pads clips shorter than half a second with silence and rejects empty clips or recordings longer than 30 seconds.

```typescript
const result = await decisionMaker.decide({
  type: 'score',
  audio,
  instructions: 'How much background noise can you hear?',
  levels: ['None', 'Some', 'A lot'],
});

console.log(result.score, result.probabilities);
```

The program fits 887 tokens. An image takes 64 positions and audio takes about one position per 80 ms. A 30-second clip leaves 512 positions for the question, options and text context. D1 truncates long instructions and option descriptions, then fits the beginning of `state` into the remaining space.

## Imperative API

Outside React, call [`createD1DecisionMaker`](../../06-api-reference/functions/createD1DecisionMaker.md) with local paths. Reuse the instance across questions and call `dispose()` when you finish.

```typescript
import { createD1DecisionMaker, download, models } from 'react-native-executorch';

const config = await download(models.decisionMaking.D1_OMNI_600M.DEFAULT);
const decisionMaker = await createD1DecisionMaker(config);

try {
  const result = await decisionMaker.decide({
    type: 'boolean',
    state: 'Turn the sound up.',
    instructions: 'Is the user asking to change the volume?',
  });

  console.log(result.value);
} finally {
  decisionMaker.dispose();
}
```

## Synchronous Execution

Inside a dedicated [worklet runtime](../../03-core-and-advanced/06-worklets-and-threading.md), use `decideWorklet` to get the same result synchronously. Inference blocks the calling thread, so use `decide` on the React Native JS thread.

```typescript
const result = decisionMaker.decideWorklet({
  type: 'boolean',
  state: 'Mute the speakers.',
  instructions: 'Should the sound be turned off?',
});

console.log(result.value);
```

## Available Models

[LiquidAI D1 Omni 600M](https://huggingface.co/software-mansion/d1-omni-600M-ExecuTorch) is available under `models.decisionMaking.D1_OMNI_600M`. Enable `decisionMaking` if you select native features individually.

| Preset                    | Platform                                        | Backends                                                    |
| ------------------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| `MLX_COREML_XNNPACK_INT8` | Physical iPhone or iPad running iOS 18 or newer | MLX for decisions, Core ML for images and XNNPACK for audio |
| `QNN_XNNPACK_8DA8W`       | Supported Snapdragon devices running Android    | QNN for images and XNNPACK for audio and decisions          |
| `XNNPACK_8DA8W`           | Android and iOS                                 | XNNPACK for all inputs                                      |

All variants require XNNPACK. On supported Android devices, `DEFAULT` selects `QNN_XNNPACK_8DA8W` when you [enable QNN](../../03-core-and-advanced/08-native-libraries.md#qnn). Only the image encoder runs on the NPU.

On physical iOS devices that link MLX and Core ML, `DEFAULT` selects `MLX_COREML_XNNPACK_INT8`. All other configurations use `XNNPACK_8DA8W`.

## API Reference

### Hooks & Pipelines

- [`useDecisionMaker`](../../06-api-reference/functions/useDecisionMaker.md) — React hook for loading and running a decision model.
- [`createD1DecisionMaker`](../../06-api-reference/functions/createD1DecisionMaker.md) — Create a D1 Omni pipeline from local files.

### Types & Options

- [`DecisionModel`](../../06-api-reference/type-aliases/DecisionModel.md) — Model configuration accepted by the hook.
- [`D1DecisionModel`](../../06-api-reference/type-aliases/D1DecisionModel.md) — D1 program and tokenizer paths.
- [`DecisionMaker`](../../06-api-reference/type-aliases/DecisionMaker.md) — Asynchronous and synchronous methods and resource cleanup.
- [`DecisionInput`](../../06-api-reference/type-aliases/DecisionInput.md) — Supported inputs and question types.
- [`DecisionResult`](../../06-api-reference/type-aliases/DecisionResult.md) — Return fields for each question type.

### Model Presets

- [`models.decisionMaking`](../../06-api-reference/variables/models.md#decisionmaking) — D1 Omni programs and matching tokenizers.

:::info Source Code

- [`src/extensions/nlp/tasks/d1DecisionMaking.ts` ↗](https://github.com/software-mansion/react-native-executorch/blob/main/packages/react-native-executorch/src/extensions/nlp/tasks/d1DecisionMaking.ts)
- [`src/hooks/useDecisionMaker.ts` ↗](https://github.com/software-mansion/react-native-executorch/blob/main/packages/react-native-executorch/src/hooks/useDecisionMaker.ts)
  :::
