/**
 * versorMT multilingual encoder-decoder translation task pipeline.
 */

import type { WorkletRuntime } from 'react-native-worklets';
import { scheduleOnRN, createSynchronizable } from 'react-native-worklets';

import { tensor, type Tensor } from '../../../core/tensor';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import {
  constraint,
  f32,
  i64,
  method,
  validateSpec,
  DynamicDim as Dyn,
} from '../../../core/schema';
import { createResourceScope } from '../../../core/lifetime';

import { argmax } from '../../math';
import { loadTokenizer } from '../tokenizer';
import { RnExecuTorchError } from '../../../core/error';
import {
  splitSentences,
  type TranslationLanguages,
  type Translator,
} from '../utils/translationUtils';

// Positions in the decoder's self-attention KV cache, i.e. the most tokens one
// passage can translate to.
const MAX_TARGET_LEN = 512;
// One cross-attention key and value per decoder layer (versorMT-EU10 has 3).
const NUM_CROSS_KV = 6;
// Sentences of one line are translated together up to this many source
// tokens (or the model's maximum source length, if lower), which keeps the
// translation well inside MAX_TARGET_LEN.
const MAX_PASSAGE_TOKENS = 256;
// A token that would repeat an n-gram of the translation is never chosen (the
// model's default decoding setting).
const NO_REPEAT_NGRAM = 3;

// The tokens that would complete an n-gram already in `row`.
function bannedTokens(row: readonly number[]): number[] {
  'worklet';
  const banned: number[] = [];
  const n = NO_REPEAT_NGRAM - 1;
  if (row.length < NO_REPEAT_NGRAM) return banned;
  for (let i = 0; i + n < row.length; i++) {
    let match = true;
    for (let j = 0; j < n; j++) {
      if (row[i + j] !== row[row.length - n + j]) {
        match = false;
        break;
      }
    }
    if (match) banned.push(row[i + n]!);
  }
  return banned;
}

/**
 * Paths and metadata required to instantiate a versorMT translator. One model
 * translates between any two of its languages.
 * @category NLP / Types
 */
export type VersorTranslatorModel = {
  /** Identifies the pipeline this config belongs to. */
  readonly name: 'versor';
  /** Model source: a local or remote path, program and data paths, or callback loaders. */
  readonly modelPath: ModelSource;
  /** Local path or remote URL of the tokenizer file. */
  readonly tokenizerPath: string;
  /**
   * ISO 639-1 codes of the languages the model translates between, in the
   * order the model indexes them.
   */
  readonly languages: readonly string[];
};

/**
 * versorMT translation task runner. Each line of the text is translated in
 * passages of up to 256 source tokens (fewer if the model's maximum source
 * length is lower).
 * @category NLP / Types
 */
export type VersorTranslator = Translator & {
  /**
   * Synchronous version of {@link Translator.translate} to be executed
   * directly on the caller or worklet thread.
   */
  readonly translateWorklet: (
    text: string,
    languages: TranslationLanguages,
    onToken?: (token: string) => void
  ) => string;
};

/**
 * Creates a translator for versorMT models such as versorMT-EU10.
 *
 * The source passage is encoded once, for the chosen language pair, into
 * per-layer cross-attention keys and values, then decoded greedily one token
 * at a time from `<s>` until `</s>`, never repeating a 3-gram. A sentence too
 * long for one passage is split between words.
 * @category NLP / Tasks
 * @param config Model and tokenizer paths and the model's languages. See
 * {@link VersorTranslatorModel}.
 * @param runtime Optional worklet runtime thread on which to run the model
 * execution.
 * @returns A promise resolving to the instantiated {@link VersorTranslator}.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if the model or
 * tokenizer fails to load, or `SCHEMA_MISMATCH` if the model schema does not
 * match the versorMT specification.
 */
export async function createVersorTranslator(
  config: VersorTranslatorModel,
  runtime?: WorkletRuntime
): Promise<VersorTranslator> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, tokenizerPath } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));

    // The source length S must agree across the ids, the mask and every
    // cross-attention key and value.
    const crossKv = Array(NUM_CROSS_KV).fill(f32('H', Dyn('S'), 'Dh'));
    const kvIndices = [...Array(NUM_CROSS_KV).keys()];
    const sourceDim = (paramSide: 'input' | 'output', tensorIdx: number) =>
      ({ paramSide, tensorIdx, dimIdx: 1 }) as const;
    const encodeSpec = method('encode', [i64(1, Dyn('S')), i64(1, Dyn('S')), i64(2)], crossKv, [
      constraint.equality(sourceDim('input', 0), sourceDim('input', 1)),
      ...kvIndices.map((i) => constraint.equality(sourceDim('input', 0), sourceDim('output', i))),
    ]);
    const { dims, variant } = validateSpec(model.schema, {
      // K greedy steps per call, with the no-repeat rule applied in the model.
      steps: {
        ...encodeSpec,
        ...method(
          'decode_k',
          [i64(1, 1), i64(1), i64(1, Dyn('S')), i64(1, 'T'), ...crossKv],
          [i64(1, 'K')],
          kvIndices.map((i) =>
            constraint.equality(sourceDim('input', 2), sourceDim('input', 4 + i))
          )
        ),
      },
      default: {
        ...encodeSpec,
        ...method(
          'decode',
          [i64(1, 1), i64(1), i64(1, Dyn('S')), ...crossKv],
          [f32(1, 1, 'V')],
          kvIndices.map((i) =>
            constraint.equality(sourceDim('input', 2), sourceDim('input', 3 + i))
          )
        ),
      },
    });

    const [sourceLen] = dims.range('S');
    const [numHeads, headDim] = dims.constant('H', 'Dh');
    const isStepped = variant === 'steps';
    const [vocabSize, stepsPerCall, historyLen] = isStepped
      ? [1, ...dims.constant('K', 'T')]
      : [dims.constant('V')[0]!, 1, MAX_TARGET_LEN];
    const maxTargetLen = Math.min(MAX_TARGET_LEN, historyLen);
    // Backends with static shapes export a fixed source length; shorter
    // inputs are padded and masked.
    const isPadded = sourceLen.min === sourceLen.max;
    const passageTokens = Math.min(MAX_PASSAGE_TOKENS, sourceLen.max);

    const bosToken = tokenizer.tokenToId('<s>');
    const eosToken = tokenizer.tokenToId('</s>');
    const languages = [...config.languages];

    const tensors = [
      tensor('int64', [2]), // tLanguages
      tensor('int64', [1, 1]), // tToken
      tensor('int64', [1]), // tPosition
      tensor('float32', [1, 1, vocabSize]), // tLogits
      tensor('int32', [1, 1, 1]), // tArgmax
      tensor('int64', [1, historyLen]), // tHistory
      tensor('int64', [1, stepsPerCall]), // tSteps
    ] as const;
    tensors.forEach(scope.track);
    const [tLanguages, tToken, tPosition, tLogits, tArgmax, tHistory, tSteps] = tensors;

    // Encoder inputs and outputs depend on the source length, so they are
    // allocated per passage unless that length is fixed.
    const allocateSource = (len: number): Tensor[] => {
      'worklet';
      return [
        tensor('int64', [1, len]), // tSourceIds
        tensor('int64', [1, len]), // tSourceMask
        ...Array.from({ length: NUM_CROSS_KV }, () => tensor('float32', [numHeads, len, headDim])),
      ];
    };
    const paddedSource = isPadded ? allocateSource(sourceLen.max) : [];
    paddedSource.forEach(scope.track);

    const isCancelled = createSynchronizable(false);

    const nextToken = (row: readonly number[]): number => {
      'worklet';
      const token = tLogits.through(argmax, tArgmax).getData(new Int32Array(1))[0]!;
      const banned = bannedTokens(row);
      if (!banned.includes(token)) return token;
      // Rare: the best token repeats an n-gram, so take the best allowed one.
      const logitsData = tLogits.getData(new Float32Array(vocabSize));
      for (const b of banned) logitsData[b] = -Infinity;
      let best = 0;
      for (let i = 1; i < vocabSize; i++) if (logitsData[i]! > logitsData[best]!) best = i;
      return best;
    };

    // Translates source ids that fit the model's source length.
    const translateChunk = (ids: readonly number[], onText: (text: string) => void): string => {
      'worklet';
      const len = isPadded ? sourceLen.max : ids.length;
      const idsData = new BigInt64Array(len);
      const maskData = new BigInt64Array(len);
      ids.forEach((id, i) => {
        idsData[i] = BigInt(id);
        maskData[i] = 1n;
      });

      const source = isPadded ? paddedSource : allocateSource(len);
      try {
        const [tSourceIds, tSourceMask, ...tCrossKv] = source as [Tensor, Tensor, ...Tensor[]];
        tSourceIds.setData(idsData);
        tSourceMask.setData(maskData);
        model.execute('encode', [tSourceIds, tSourceMask, tLanguages], tCrossKv);

        const row = [bosToken];
        let decoded = '';
        // Appends a token; false once the translation has ended. No 'worklet'
        // directive: a nested worklet copies its closure, so the writes to
        // `row` and `decoded` would be lost.
        const accept = (token: number): boolean => {
          if (token === eosToken) return false;
          row.push(token);
          // SentencePiece spacing depends on the following piece, so stream
          // the growth of the whole decoded text instead of single pieces.
          const next = tokenizer.decode(Int32Array.from(row.slice(1)));
          if (next.startsWith(decoded) && next.length > decoded.length) {
            onText(next.slice(decoded.length));
          }
          decoded = next;
          return true;
        };

        if (isStepped) {
          const history = new BigInt64Array(historyLen);
          const steps = new BigInt64Array(stepsPerCall);
          let running = true;
          for (
            let position = 0;
            running && position + stepsPerCall <= maxTargetLen;
            position += stepsPerCall
          ) {
            if (isCancelled.getBlocking()) break;
            // The model reads the row up to and including `position`.
            for (let p = Math.max(0, position - stepsPerCall + 1); p <= position; p++) {
              history[p] = BigInt(row[p]!);
            }
            tToken.setData(BigInt64Array.of(BigInt(row[position]!)));
            tPosition.setData(BigInt64Array.of(BigInt(position)));
            tHistory.setData(history);
            model.execute(
              'decode_k',
              [tToken, tPosition, tSourceMask, tHistory, ...tCrossKv],
              [tSteps]
            );
            tSteps.getData(steps);
            for (const token of steps) {
              running = accept(Number(token));
              if (!running) break;
            }
          }
          return decoded;
        }

        for (let position = 0; position < maxTargetLen; position++) {
          if (isCancelled.getBlocking()) break;

          tToken.setData(BigInt64Array.of(BigInt(row[row.length - 1]!)));
          tPosition.setData(BigInt64Array.of(BigInt(position)));
          model.execute('decode', [tToken, tPosition, tSourceMask, ...tCrossKv], [tLogits]);
          if (!accept(nextToken(row))) break;
        }
        return decoded;
      } finally {
        if (!isPadded) source.forEach((t) => t.dispose());
      }
    };

    // A passage longer than passageTokens (one very long sentence) is
    // translated in chunks that end before a word start.
    const translatePassage = (text: string, onText: (text: string) => void): string => {
      'worklet';
      const ids = Array.from(tokenizer.encode(text));
      const chunks: string[] = [];
      for (let start = 0; start < ids.length && !isCancelled.getBlocking(); ) {
        let end = Math.min(start + passageTokens, ids.length);
        if (end < ids.length) {
          let wordStart = end;
          while (wordStart > start && !tokenizer.idToToken(ids[wordStart]!).startsWith('\u2581')) {
            wordStart--;
          }
          if (wordStart > start) end = wordStart;
        }
        if (chunks.length > 0) onText(' ');
        chunks.push(translateChunk(ids.slice(start, end), onText));
        start = end;
      }
      return chunks.join(' ');
    };

    const translateWorklet = (
      text: string,
      { sourceLanguage, targetLanguage }: TranslationLanguages,
      onToken?: (token: string) => void
    ): string => {
      'worklet';
      for (const code of [sourceLanguage, targetLanguage]) {
        if (!languages.includes(code)) {
          throw RnExecuTorchError('INVALID_ARGUMENT', `translate: unsupported language '${code}'.`);
        }
      }
      if (sourceLanguage === targetLanguage) {
        throw RnExecuTorchError(
          'INVALID_ARGUMENT',
          'translate: the source and target language must differ.'
        );
      }
      tLanguages.setData(
        BigInt64Array.of(
          BigInt(languages.indexOf(sourceLanguage)),
          BigInt(languages.indexOf(targetLanguage))
        )
      );
      isCancelled.setBlocking(false);

      const emit = (piece: string) => {
        'worklet';
        if (onToken && piece !== '') scheduleOnRN(onToken, piece);
      };

      // Consecutive sentences of one line form a passage while it stays
      // within passageTokens; line breaks always end one.
      let result = '';
      let passage = '';
      let passageLength = 0;
      for (const { sentence, separator } of splitSentences(text)) {
        if (isCancelled.getBlocking()) break;
        if (sentence.trim() !== '') {
          const tokens = tokenizer.encode(sentence).length;
          if (passage !== '' && passageLength + tokens > passageTokens) {
            result += translatePassage(passage, emit) + ' ';
            emit(' ');
            passage = '';
            passageLength = 0;
          }
          passage = passage === '' ? sentence : `${passage} ${sentence}`;
          passageLength += tokens;
        }
        // The last segment's separator is empty, so every passage ends here.
        if (separator !== ' ') {
          if (passage !== '' && !isCancelled.getBlocking()) {
            result += translatePassage(passage, emit);
          }
          passage = '';
          passageLength = 0;
          emit(separator);
          result += separator;
        }
      }
      return result.trim();
    };

    const translate = wrapAsync(translateWorklet, runtime);
    const translateStop = () => isCancelled.setBlocking(true);

    return { dispose, translate, translateWorklet, translateStop };
  } catch (error) {
    dispose();
    throw error;
  }
}
