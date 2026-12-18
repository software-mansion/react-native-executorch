import type { WorkletRuntime } from 'react-native-worklets';

import { RnExecuTorchError } from '../../../core/error';
import type { ModelSource } from '../../../core/model';

export type DecisionModel = {
  readonly modelPath: ModelSource;
  readonly tokenizerPath: string;
};

// Start with one multiple-choice question over a text state.
export type DecisionInput = {
  readonly state: string;
  readonly instructions: string;
  // Map stable application labels to descriptions for the model.
  readonly choices: Readonly<Record<string, string>>;
};

export type DecisionResult = {
  readonly label: string;
  // One probability per input label, including the winning label.
  readonly probabilities: Readonly<Record<string, number>>;
};

export type DecisionMaker = {
  readonly dispose: () => void;
  readonly decide: (input: DecisionInput) => Promise<DecisionResult>;
  readonly decideWorklet: (input: DecisionInput) => DecisionResult;
};

export async function createDecisionMaker(
  _config: DecisionModel,
  _runtime?: WorkletRuntime
): Promise<DecisionMaker> {
  // TODO(#1563): Verify d1 prompt formatting and choice scoring against the text export.
  throw RnExecuTorchError(
    'LOAD_FAILED',
    'createDecisionMaker: Decision inference is not implemented.'
  );
}
