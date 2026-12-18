import { RnExecuTorchError } from '../../../core/error';
import type { Tokenizer } from '../tokenizer';
import type { DecisionInput } from '../tasks/d1DecisionMaking';

// LiquidAI/d1-omni-600M config.json (02b55d7). Columns correspond to the
// option counts in prompt.py: 2, 3–5, 6–10 and 11+. A boolean has two options.
const OPTION_LIMITS = [2, 5, 10, Infinity] as const;

const TEMPERATURES = {
  choice: [1.7465145587921143, 1.3998981714248657, 1.1751071214675903, 1.372515082359314],
  score: [1, 1.7301132678985596, 1],
  boolean: [1.6663223505020142],
} as const;

const QUESTION_TYPES = { choice: 0, score: 1, boolean: 2 } as const;

const MAX_SCORE_LEVELS = 10;
const MIN_OPTION_BUDGET = 96;
const TOKENS_PER_OPTION = 24;
const QUESTION_OVERHEAD = 32;
const OPTION_DELIMITERS = 3;

/**
 * Resolves the reserved D1 tokens once when the decision maker is created.
 * @param tokenizer Tokenizer shipped with the D1 checkpoint.
 * @returns Token IDs for the prompt delimiters and the option marker.
 */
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

/**
 * Escapes reserved token spellings in user text before tokenization so that
 * a literal marker in the state cannot introduce another option.
 * @param tokenizer D1 tokenizer.
 * @param text User-provided state, instructions or option text.
 * @param limit Maximum number of tokens to keep from the start.
 * @returns Token IDs without automatically inserted delimiters.
 */
function encode(tokenizer: Tokenizer, text: string, limit: number) {
  'worklet';

  const escaped = text.replace(/<\|([A-Za-z0-9_]+)\|>/g, '<¦$1¦>');
  const ids = tokenizer.encode(escaped);

  return Array.from(ids.subarray(0, limit));
}

/**
 * Looks up the checkpoint temperature for a validated question.
 * @param type Question type as supplied by the caller.
 * @param count Number of active options, excluding padding.
 * @returns Divisor applied to the logits before softmax.
 */
function temperatureFor(type: DecisionInput['type'], count: number) {
  'worklet';

  const bucket = OPTION_LIMITS.findIndex((limit) => count <= limit);

  return TEMPERATURES[type][bucket]!;
}

/**
 * Renders the option strings in the order expected by the D1 text head.
 * @param input A single choice, score or boolean question.
 * @returns Ordered option descriptions and the original labels for choice results.
 */
function renderOptions(input: DecisionInput) {
  'worklet';

  switch (input.type) {
    case 'choice': {
      const labels = Object.keys(input.choices);
      const options = labels.map((label) => {
        const description = input.choices[label];
        return description ? label + ': ' + description : label;
      });

      return { labels, options };
    }

    case 'score': {
      const options = input.levels.map((level, i) => 'level ' + i + ': ' + level);

      return { labels: [], options };
    }

    case 'boolean': {
      // The text head always scores false first and true second.
      const options = ['false: no, the statement does not hold', 'true: yes, the statement holds'];

      return { labels: [], options };
    }

    default:
      throw RnExecuTorchError('INVALID_ARGUMENT', 'decide: Unknown question type.');
  }
}

/**
 * Packs one D1 question and records the absolute position of each option marker.
 * Instructions and descriptions have separate budgets. The remaining context
 * holds the start of the state, so truncation cannot drop an option.
 * @param input Text state and question to evaluate.
 * @param tokenizer D1 tokenizer.
 * @param tokens Delimiters resolved by {@link d1Tokens}.
 * @param maxLength Maximum sequence length accepted by the program.
 * @param capacity Number of option slots in the decision head.
 * @returns Token IDs, zero-padded marker positions and metadata for decoding.
 * @throws {RnExecuTorchError} If the options or question do not fit the model.
 */
export function prepareDecision(
  input: DecisionInput,
  tokenizer: Tokenizer,
  tokens: ReturnType<typeof d1Tokens>,
  maxLength: number,
  capacity: number
) {
  'worklet';

  const { labels, options } = renderOptions(input);
  const questionType = QUESTION_TYPES[input.type];
  const count = options.length;
  const max = input.type === 'score' ? Math.min(MAX_SCORE_LEVELS, capacity) : capacity;

  if (count < 2 || count > max) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      `decide: Expected 2 to ${max} options, got ${count}.`
    );
  }

  // Reserve the question first. Each option needs three delimiters in
  // addition to its share of the text budget.
  const requested = TOKENS_PER_OPTION * count + QUESTION_OVERHEAD;
  const budget = Math.max(MIN_OPTION_BUDGET, Math.min(requested, Math.floor(maxLength / 2)));
  const perOption = Math.max(2, Math.floor(budget / count) - OPTION_DELIMITERS);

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
