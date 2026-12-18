import { RnExecuTorchError } from '../../../core/error';
import type { Tokenizer } from '../tokenizer';
import type { DecisionInput } from '../tasks/decisionMaking';

// LiquidAI/d1-omni-600M prompt.py, revision 02b55d7. Resolve delimiters once
// and encode user text separately so it cannot inject an option marker.
export function d1Tokens(tokenizer: Tokenizer) {
  return {
    bos: tokenizer.tokenToId('<|startoftext|>'),
    state: tokenizer.tokenToId('<|reserved_7|>'),
    question: tokenizer.tokenToId('<|reserved_8|>'),
    option: tokenizer.tokenToId('<|reserved_9|>'),
    end: tokenizer.tokenToId('<|reserved_10|>'),
    decide: tokenizer.tokenToId('<|reserved_11|>'),
    marker: tokenizer.tokenToId('<|mask|>'),
  };
}

function encode(tokenizer: Tokenizer, text: string, limit: number) {
  'worklet';

  const escaped = text.replace(/<\|([A-Za-z0-9_]+)\|>/g, '<¦$1¦>');
  const ids = tokenizer.encode(escaped);

  return Array.from(ids.subarray(0, limit));
}

// D1 calibrates its logits by question type and number of actual options.
// Values come from the text checkpoint's config.json.
function temperatureFor(type: DecisionInput['type'], count: number) {
  'worklet';

  if (type === 'boolean') return 1.6663223505020142;
  if (type === 'score') return count >= 3 && count <= 5 ? 1.7301132678985596 : 1;

  if (count === 2) return 1.7465145587921143;
  if (count <= 5) return 1.3998981714248657;
  if (count <= 10) return 1.1751071214675903;

  return 1.372515082359314;
}

function renderOptions(input: DecisionInput) {
  'worklet';

  switch (input.type) {
    case 'choice': {
      const labels = Object.keys(input.choices);
      const options = labels.map((label) => {
        const description = input.choices[label];
        return description ? label + ': ' + description : label;
      });

      return { labels, options, questionType: 0 };
    }

    case 'score': {
      const options = input.levels.map((level, i) => 'level ' + i + ': ' + level);

      return { labels: [], options, questionType: 1 };
    }

    case 'boolean': {
      // The text head always scores false first and true second.
      const options = ['false: no, the statement does not hold', 'true: yes, the statement holds'];

      return { labels: [], options, questionType: 2 };
    }

    default:
      throw RnExecuTorchError('INVALID_ARGUMENT', 'decide: Unknown question type.');
  }
}

export function prepareDecision(
  input: DecisionInput,
  tokenizer: Tokenizer,
  tokens: ReturnType<typeof d1Tokens>,
  maxLength: number,
  capacity: number
) {
  'worklet';

  const { labels, options, questionType } = renderOptions(input);
  const count = options.length;
  const max = input.type === 'score' ? Math.min(10, capacity) : capacity;

  if (count < 2 || count > max) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      `decide: Expected 2 to ${max} options, got ${count}.`
    );
  }

  // Reserve the question first. Each option needs three delimiters in
  // addition to its share of the text budget.
  const budget = Math.max(96, Math.min(24 * count + 32, Math.floor(maxLength / 2)));
  const perOption = Math.max(2, Math.floor((budget - 3 * count) / count));

  const question = [tokens.question, ...encode(tokenizer, input.instructions, budget - 1)];
  const markers: number[] = [];

  for (const option of options) {
    const description = encode(tokenizer, ' ' + option, perOption);

    markers.push(question.length + 1);
    question.push(tokens.option, tokens.marker, ...description, tokens.end);
  }

  question.push(tokens.decide);

  // Leave two positions for BOS and the state delimiter.
  const room = maxLength - question.length - 2;

  if (room < 0) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'decide: Question and options exceed the model context.'
    );
  }

  const prefix = [tokens.bos, tokens.state, ...encode(tokenizer, input.state, room)];
  const positions = new BigInt64Array(capacity);

  for (let i = 0; i < count; i++) {
    positions[i] = BigInt(prefix.length + markers[i]!);
  }

  const temperature = temperatureFor(input.type, count);

  return { ids: prefix.concat(question), positions, count, labels, temperature, questionType };
}
