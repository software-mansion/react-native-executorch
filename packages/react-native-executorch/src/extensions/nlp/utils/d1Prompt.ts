import { RnExecuTorchError } from '../../../core/error';
import type { Tokenizer } from '../tokenizer';
import type { DecisionInput } from '../tasks/d1DecisionMaking';

// LiquidAI/d1-omni-600M config.json (02b55d7). Columns correspond to the
// option counts in prompt.py: 2, 3–5, 6–10 and 11+. A boolean has two options.
const OPTION_LIMITS = [2, 5, 10, Infinity] as const;

const TEMPERATURES = {
  boolean: [1.6663223505020142],
  choice: [1.7465145587921143, 1.3998981714248657, 1.1751071214675903, 1.372515082359314],
  score: [1, 1.7301132678985596, 1],
} as const;

const QUESTION_TYPES = {
  boolean: 2,
  choice: 0,
  score: 1,
} as const;

const MAX_SCORE_LEVELS = 10;
const MIN_OPTION_BUDGET = 96;
const TOKENS_PER_OPTION = 24;
const QUESTION_OVERHEAD = 32;
const OPTION_DELIMITERS = 3;
const PROMPT_DELIMITERS = 4; // BOS, state, question and decide.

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
    marker: tokenizer.tokenToId('<|mask|>'),
    end: tokenizer.tokenToId('<|reserved_10|>'),

    decide: tokenizer.tokenToId('<|reserved_11|>'),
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

  const escaped = text
    .replace(/<\|([A-Za-z0-9_]+)\|>/g, '<¦$1¦>')
    .replace(/<(image|\/?think)>/g, '‹$1›');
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
 * Renders the option strings in the order expected by the D1 decision head.
 * @param input A single choice, score or boolean question.
 * @returns Ordered option descriptions and the original labels for choice results.
 */
function renderOptions(input: DecisionInput) {
  'worklet';

  switch (input.type) {
    case 'choice': {
      const labels = Object.keys(input.choices);
      const options = labels.map((label, index) => {
        const description = input.choices[label];

        if (input.audio) {
          const key = String(index).padStart(3, '0');
          return 'option_' + key + ': ' + (description || label);
        }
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
      const options =
        input.image || input.audio
          ? ['false: no', 'true: yes']
          : ['false: no, the statement does not hold', 'true: yes, the statement holds'];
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
 * @param input The question, answer options and optional text context.
 * @param tokenizer D1 tokenizer.
 * @param tokens Delimiters resolved by {@link d1Tokens}.
 * @param maxLength Maximum sequence length accepted by the program.
 * @param capacity Number of option slots in the decision head.
 * @param mediaTokens Number of media embeddings preceding the text.
 * @returns Token IDs, zero-padded marker positions and metadata for decoding.
 * @throws {RnExecuTorchError} If the options or question do not fit the model.
 */
export function prepareDecision(
  input: DecisionInput,
  tokenizer: Tokenizer,
  tokens: ReturnType<typeof d1Tokens>,
  maxLength: number,
  capacity: number,
  mediaTokens: number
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
  const textLength = maxLength - mediaTokens;
  const requested = TOKENS_PER_OPTION * count + QUESTION_OVERHEAD;
  const budget = Math.max(MIN_OPTION_BUDGET, Math.min(requested, Math.floor(textLength / 2)));
  const perOption = Math.max(2, Math.floor(budget / count) - OPTION_DELIMITERS);

  const descriptions = options.map((option) => encode(tokenizer, ' ' + option, perOption));
  const optionLength = descriptions.reduce((sum, ids) => sum + ids.length + OPTION_DELIMITERS, 0);
  const available = textLength - PROMPT_DELIMITERS - optionLength;

  if (available < 0) {
    throw RnExecuTorchError(
      'INVALID_ARGUMENT',
      'decide: Question and options exceed the model context.'
    );
  }

  const instructions = encode(tokenizer, input.instructions, Math.min(budget - 1, available));
  const question = [tokens.question, ...instructions];
  const markers: number[] = [];

  for (const description of descriptions) {
    markers.push(question.length + 1);
    question.push(tokens.option, tokens.marker, ...description, tokens.end);
  }

  question.push(tokens.decide);

  const room = available - instructions.length;
  const state = input.state ?? (input.audio ? '{}' : '');
  const prefix = [tokens.bos, tokens.state, ...encode(tokenizer, state, room)];
  const positions = new BigInt64Array(capacity);

  for (let i = 0; i < count; i++) {
    positions[i] = BigInt(mediaTokens + prefix.length + markers[i]!);
  }

  const temperature = mediaTokens ? 1 : temperatureFor(input.type, count);

  return { ids: prefix.concat(question), positions, count, labels, temperature, questionType };
}
