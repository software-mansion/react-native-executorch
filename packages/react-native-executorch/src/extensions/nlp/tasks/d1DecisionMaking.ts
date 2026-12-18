import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { constraint, DynamicDim, f32, i64, method, ui8, validateSpec } from '../../../core/schema';
import { tensor } from '../../../core/tensor';

import { loadTokenizer } from '../tokenizer';
import { d1Tokens, prepareDecision } from '../utils/d1Prompt';

/**
 * Text-only D1 program and matching tokenizer.
 * @category NLP / Types
 */
export type D1DecisionModel = {
  /** ExecuTorch program containing the text encoder and decision head. */
  readonly modelPath: ModelSource;

  /** Path or URL of the checkpoint's tokenizer.json. */
  readonly tokenizerPath: string;
};

/**
 * One question over a text state. D1 truncates long instructions and option
 * descriptions, then fits as much of the state as possible from the start.
 * @category NLP / Types
 */
export type DecisionInput = {
  /** Text to evaluate. */
  readonly state: string;

  /** The question to answer about the state. */
  readonly instructions: string;
} & (
  | {
      readonly type: 'choice';
      /** At least two labels. Use an empty description for a self-explanatory label. */
      readonly choices: Readonly<Record<string, string>>;
    }
  | { readonly type: 'boolean' }
  | {
      readonly type: 'score';
      /** Two to ten level descriptions, ordered from lowest to highest. */
      readonly levels: readonly string[];
    }
);

/**
 * The result matches the question type passed to the decision maker.
 * @category NLP / Types
 */
export type DecisionResult =
  | {
      readonly type: 'choice';
      /** Label with the highest probability. */
      readonly label: string;
      /** Probability assigned to the winning label. */
      readonly confidence: number;
      readonly probabilities: Readonly<Record<string, number>>;
    }
  | {
      readonly type: 'boolean';
      readonly value: boolean;
      /** Probability of true, even when the predicted value is false. */
      readonly probability: number;
    }
  | {
      readonly type: 'score';
      /** Expected zero-based level index, which can be fractional. */
      readonly score: number;
      /** Probabilities in the same order as the supplied levels. */
      readonly probabilities: readonly number[];
    };

type ResultFor<T extends DecisionInput> = Extract<DecisionResult, { type: T['type'] }>;

/**
 * Scores one question per forward pass, without generating text.
 * @category NLP / Types
 */
export type DecisionMaker = {
  /** Releases the model, tokenizer and reusable tensors. */
  readonly dispose: () => void;

  /** Runs the question on the worklet runtime. */
  readonly decide: <T extends DecisionInput>(input: T) => Promise<ResultFor<T>>;

  /** Synchronously runs the same question on the calling runtime. */
  readonly decideWorklet: <T extends DecisionInput>(input: T) => ResultFor<T>;
};

/**
 * Converts active logits into a distribution and decodes the requested answer.
 * @param type Question type determining how probabilities are interpreted.
 * @param logits Raw output for all marker slots, including padding.
 * @param prompt Option order, active count and calibration for this question.
 * @returns The winning label, boolean decision or expected score.
 */
function decode(
  type: DecisionInput['type'],
  logits: Float32Array,
  prompt: ReturnType<typeof prepareDecision>
): DecisionResult {
  'worklet';

  const { count, temperature, labels } = prompt;

  // Normalize only real choices. Padded slots have no corresponding label.
  let best = 0;

  for (let i = 0; i < count; i++) {
    if (!Number.isFinite(logits[i])) {
      throw RnExecuTorchError('EXECUTION_FAILED', 'decide: Non-finite choice logit.');
    }

    if (logits[i]! > logits[best]!) best = i;
  }

  const peak = logits[best]!;
  const weights = Array.from(logits.subarray(0, count), (logit) =>
    Math.exp((logit - peak) / temperature)
  );

  const sum = weights.reduce((a, b) => a + b, 0);
  const probabilities = weights.map((weight) => weight / sum);

  switch (type) {
    case 'boolean':
      return { type, value: best === 1, probability: probabilities[1]! };

    case 'score':
      return {
        type,
        score: probabilities.reduce((total, p, i) => total + i * p, 0),
        probabilities,
      };

    case 'choice':
      return {
        type,
        label: labels[best]!,
        confidence: probabilities[best]!,
        probabilities: Object.fromEntries(labels.map((label, i) => [label, probabilities[i]!])),
      };
  }
}

/**
 * Loads a text-only LiquidAI d1-omni-600M decision maker.
 * @category NLP / Functions
 * @param config Model and tokenizer sources.
 * @param runtime Optional worklet runtime for asynchronous calls.
 * @returns A decision maker to dispose after use.
 */
export async function createD1DecisionMaker(
  config: D1DecisionModel,
  runtime?: WorkletRuntime
): Promise<DecisionMaker> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, tokenizerPath } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));

    // The sequence length varies per call. The number of option slots is
    // fixed by the export and shared by the markers, their mask and logits.
    const { dims } = validateSpec(model.schema, {
      text: method(
        'forward',
        [i64(1, DynamicDim('S')), ui8(1, DynamicDim('S')), i64(1, 'K'), ui8(1, 'K'), i64(1)],
        [f32(1, 'K')],
        [
          constraint.equality(
            { paramSide: 'input', tensorIdx: 0, dimIdx: 1 },
            { paramSide: 'input', tensorIdx: 1, dimIdx: 1 }
          ),
        ]
      ),
    });

    const [capacity] = dims.constant('K');
    const [range] = dims.range('S');

    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));
    const tokens = d1Tokens(tokenizer);

    const tensors = [
      scope.track(tensor('int64', [1, capacity])),
      scope.track(tensor('uint8', [1, capacity])),
      scope.track(tensor('int64', [1])),
      scope.track(tensor('float32', [1, capacity])),
    ] as const;

    const [tPositions, tActive, tType, tLogits] = tensors;

    const decideWorklet = (input: DecisionInput): DecisionResult => {
      'worklet';

      const prompt = prepareDecision(input, tokenizer, tokens, range.max, capacity);
      const { ids, positions, questionType, count } = prompt;

      const steps = Math.ceil((ids.length - range.min) / range.step);
      const length = range.min + Math.max(0, steps) * range.step;

      const tokenIds = new BigInt64Array(length);
      const attentionMask = new Uint8Array(length).fill(1, 0, ids.length);

      for (let i = 0; i < ids.length; i++) {
        tokenIds[i] = BigInt(ids[i]!);
      }

      const inputs = createResourceScope();

      try {
        const tIds = inputs.track(tensor('int64', [1, length], tokenIds));
        const tValid = inputs.track(tensor('uint8', [1, length], attentionMask));

        tPositions.setData(positions);
        tActive.setData(new Uint8Array(capacity).fill(1, 0, count));
        tType.setData(new BigInt64Array([BigInt(questionType)]));

        model.execute('forward', [tIds, tValid, tPositions, tActive, tType], [tLogits]);

        const logits = tLogits.getData(new Float32Array(capacity));

        return decode(input.type, logits, prompt);
      } finally {
        inputs.dispose();
      }
    };

    const decide = wrapAsync(decideWorklet, runtime);

    // Both entry points preserve the input discriminant through decode().
    return { decide, decideWorklet, dispose } as DecisionMaker;
  } catch (error) {
    dispose();
    throw error;
  }
}
