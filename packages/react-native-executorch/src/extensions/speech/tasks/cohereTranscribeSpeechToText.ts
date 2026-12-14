/**
 * Cohere Transcribe Speech-to-Text (STT) transcription and live-streaming task pipeline.
 */

import type { WorkletRuntime } from 'react-native-worklets';
import { scheduleOnRN, createSynchronizable } from 'react-native-worklets';

import { tensor, type Tensor } from '../../../core/tensor';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { f32, i64, method, validateSpec, DynamicDim as Dyn } from '../../../core/schema';

import { argmax } from '../../../extensions/math';
import { loadTokenizer } from '../../nlp/tokenizer';
import { decodeStreamed } from '../../llm/utils/streamDecoding';
import {
  createFsmnVoiceActivityDetector,
  type FsmnVadModel,
  type VadOptions,
  type VadStreamOptions,
} from './fsmnVoiceActivityDetection';
import { splitAtSpeechGaps } from '../utils/audioSplitting';
import {
  casefold,
  forcedAlign,
  isChineseOrJapaneseScript,
  mergeTokens,
  placeWordBoundaries,
  type TimedWord,
} from '../utils/wordAlignment';

export type { TimedWord } from '../utils/wordAlignment';
import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';

/**
 * Sample rate (Hz) Cohere Transcribe models expect their input waveform to be at.
 * @category Speech / Constants
 */
export const COHERE_TRANSCRIBE_SAMPLE_RATE_HZ = 16000;

const STRIDE_SIZE = 1 * COHERE_TRANSCRIBE_SAMPLE_RATE_HZ; // streaming: new samples before re-transcribing
// The decoder's start token, written alone: the model's answer for audio with no speech in it.
const NO_SPEECH_TOKEN = '▁';
const MEL_FRAMES_PER_BLOCK = 8; // the encoder halves time three times
// Word boundary placement, as Cohere's processor sets it: how far (in 10 ms
// frames) a boundary may move from the CTC alignment, the score lost per frame
// moved, and the shortest word.
const BOUNDARY_WINDOW_FRAMES = 48;
const BOUNDARY_PENALTY = 0.05;
const MIN_WORD_FRAMES = 6;
const NO_SPACE_LANGUAGES: readonly string[] = ['ja', 'zh'];

// Whether text is written without spaces: by the language when it is given,
// else by the script of `text`.
const isNoSpace = (language: string | undefined, text: string): boolean => {
  'worklet';
  return language !== undefined
    ? NO_SPACE_LANGUAGES.includes(language)
    : isChineseOrJapaneseScript(text);
};

/**
 * Language codes supported by Cohere Transcribe.
 * @category Speech / Constants
 */
// prettier-ignore
export const COHERE_TRANSCRIBE_LANGUAGES = [
  'ar', 'de', 'el', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'vi', 'zh',
] as const;

/**
 * Union type of all language codes supported by Cohere Transcribe. Derived from
 * {@link COHERE_TRANSCRIBE_LANGUAGES}.
 * @category Speech / Types
 */
export type CohereTranscribeLanguage = (typeof COHERE_TRANSCRIBE_LANGUAGES)[number];

/**
 * Options passed to a single transcription call.
 * @category Speech / Types
 */
export type CohereTranscribeSttOptions = {
  /**
   * Language of the spoken audio. Omit to let the model detect it; detection
   * is less reliable on clips shorter than about 4 s, so set it when known.
   */
  readonly language?: CohereTranscribeLanguage;
  /**
   * `verbatim` keeps fillers and repetitions as spoken; `clean` leaves them
   * out, which suits dictation.
   * @default 'verbatim'
   */
  readonly transcriptMode?: 'verbatim' | 'clean';
  /**
   * Thresholds for the speech check that runs before the model, which skips
   * audio the voice-activity detector finds no speech in. Omit to use the VAD
   * model's defaults.
   */
  readonly vadOptions?: VadOptions;
};

/**
 * Options for the live-streaming transcription API.
 * Extends {@link CohereTranscribeSttOptions} with optional VAD tuning.
 * @category Speech / Types
 */
export type CohereTranscribeStreamOptions = CohereTranscribeSttOptions & {
  /**
   * Fine-tuning knobs forwarded to the voice-activity detector, for the live
   * detection and for the transcriptions the stream starts. Omit to use
   * built-in defaults.
   */
  readonly vadOptions?: VadStreamOptions;
};

/**
 * Paths required to instantiate a Cohere Transcribe speech-to-text model.
 * @category Speech / Types
 */
export type CohereTranscribeSttModel = {
  /** Pipeline tag, which tells {@link useSpeechToText} which runner to build. */
  readonly name: 'cohere-transcribe';
  /** Local path or remote URL of the `.pte` model. */
  readonly modelPath: ModelSource;
  /** Local path or remote URL of the `tokenizer.json` file. */
  readonly tokenizerPath: string;
  /** VAD model configuration used for speech segmentation. */
  readonly vadModel: FsmnVadModel;
  /**
   * Local path or remote URL of the word timestamp head's `tokenizer.json`
   * (`alignment_tokenizer/` in the base model). Needed, with a model that
   * exports `align`, for {@link CohereTranscribeSpeechToText.transcribeWithTimestamps}.
   */
  readonly alignmentTokenizerPath?: string;
};

/**
 * A transcript with the start and end of each of its words.
 * @category Speech / Types
 */
export type CohereTranscription = {
  /** The full transcript. */
  readonly text: string;
  /**
   * Its words in order, with their times in seconds from the start of the
   * audio. Words with nothing to time (punctuation only) are left out, and so
   * is a piece spoken too fast for the model's 80 ms frames.
   */
  readonly words: readonly TimedWord[];
};

/**
 * Cohere Transcribe speech-to-text task runner.
 * @category Speech / Types
 */
export type CohereTranscribeSpeechToText = {
  /**
   * Releases all allocated native resources.
   */
  readonly dispose: () => void;

  /**
   * Asynchronously transcribes a pre-recorded mono waveform sampled at
   * {@link COHERE_TRANSCRIBE_SAMPLE_RATE_HZ}. Audio of any length is accepted;
   * recordings longer than the model's window are split at pauses the VAD
   * finds, and audio the VAD hears no speech in returns an empty string.
   * @param audio Raw 16 kHz mono PCM audio samples (Float32Array).
   * @param options Transcription options. See {@link CohereTranscribeSttOptions}.
   * @param onToken Optional callback fired on the RN thread for each decoded
   * transcript token.
   * @returns A promise resolving to the full transcript string.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if the language is
   * unsupported, `RESOURCE_BUSY` if the model is in use, or `RESOURCE_DISPOSED`
   * if disposed.
   */
  readonly transcribe: (
    audio: Float32Array,
    options?: CohereTranscribeSttOptions,
    onToken?: (token: string) => void
  ) => Promise<string>;

  /**
   * Synchronous version of {@link transcribe} to be executed directly on the
   * caller or worklet thread.
   */
  readonly transcribeWorklet: (
    audio: Float32Array,
    options?: CohereTranscribeSttOptions,
    onToken?: (token: string) => void
  ) => string;

  /**
   * Like {@link transcribe}, and also times every word: the model's word
   * timestamp head aligns the transcript on the audio (80 ms frames), then its
   * word boundary head refines each start and end to 10 ms.
   * @param audio Raw 16 kHz mono PCM audio samples (Float32Array).
   * @param options Transcription options. See {@link CohereTranscribeSttOptions}.
   * @param onToken Optional callback fired on the RN thread for each decoded
   * transcript token.
   * @returns A promise resolving to the transcript and its timed words.
   * @throws {RnExecuTorchError} With code `INVALID_STATE` if the model has no
   * `align` method or no `alignmentTokenizerPath` was given, and the codes of
   * {@link transcribe}.
   */
  readonly transcribeWithTimestamps: (
    audio: Float32Array,
    options?: CohereTranscribeSttOptions,
    onToken?: (token: string) => void
  ) => Promise<CohereTranscription>;

  /**
   * Synchronous version of {@link transcribeWithTimestamps} to be executed
   * directly on the caller or worklet thread.
   */
  readonly transcribeWithTimestampsWorklet: (
    audio: Float32Array,
    options?: CohereTranscribeSttOptions,
    onToken?: (token: string) => void
  ) => CohereTranscription;

  /**
   * Interrupts and stops any active transcription call.
   */
  readonly transcribeStop: () => void;

  /**
   * Async generator for real-time microphone transcription. Feed audio with
   * {@link streamInsert} and stop with {@link streamStop}. Yields `{ committed,
   * nonCommitted }` on every VAD or transcription event: `committed` is the
   * finalized transcript so far; `nonCommitted` is the in-progress text that
   * may still change.
   * @param options Stream options (language, transcript mode and optional VAD
   * tuning). See {@link CohereTranscribeStreamOptions}.
   * @returns An AsyncGenerator yielding transcript updates.
   * @throws {RnExecuTorchError} With code `INVALID_STATE` if a stream is still
   * in progress, which includes one stopped with {@link streamStop} whose
   * generator has not finished yet, or `INVALID_ARGUMENT` if the language is
   * unsupported.
   */
  readonly stream: (
    options?: CohereTranscribeStreamOptions
  ) => AsyncGenerator<{ committed: string; nonCommitted: string }>;

  /**
   * Signals the {@link stream} generator to finalize the current segment and
   * return. The stream stays in progress until that generator has finished:
   * wait for it before calling {@link stream} again. Safe to call even when
   * streaming is not active.
   */
  readonly streamStop: () => void;

  /**
   * Appends a new PCM chunk to the live streaming buffer consumed by
   * {@link stream}. Ignored when streaming is not active, and after
   * {@link streamStop}.
   * @param audioChunk The newly captured audio samples (16 kHz mono Float32
   * PCM).
   */
  readonly streamInsert: (audioChunk: Float32Array) => void;
};

// prettier-ignore
const cohereTranscribeSpec = {
  ...method(
    'encode', // whole blocks of samples in; every decoder layer's cross-attention keys and values out
    [f32(Dyn('Samples'))],
    [f32('KvTensors', 'Heads', Dyn('Frames'), 'HeadDim')]
  ),
  ...method(
    'decode', // one token at one position, against the encoded audio
    [i64(1, 1), i64(1), f32('KvTensors', 'Heads', Dyn('Frames'), 'HeadDim')],
    [f32(1, 'VocabSize')]
  ),
  ...method('get_max_tokens', [], [{ kind: 'Int' }]),
  ...method('get_eos_id', [], [{ kind: 'Int' }]),
} as const;

// prettier-ignore
const cohereTranscribeTimedSpec = {
  ...cohereTranscribeSpec,
  ...method(
    'align', // word timing: CTC log-probs per encoder frame, start/end log-sigmoid per mel frame
    [f32(Dyn('Samples'))],
    [f32(Dyn('Frames'), 'CtcClasses'), f32(Dyn('MelFrames'), 2)]
  ),
} as const;

/**
 * Loads a Cohere Transcribe model and returns a set of transcription helpers.
 * @category Speech / Tasks
 * @param config Model paths and VAD configuration. See {@link CohereTranscribeSttModel}.
 * @param runtime Optional worklet runtime thread on which to run the model
 * execution.
 * @returns A promise resolving to the instantiated
 * {@link CohereTranscribeSpeechToText} runner.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if the model, a tokenizer,
 * or the VAD fails to load or a tokenizer is not the model's, or
 * `SCHEMA_MISMATCH` if the model's schema does not match the Cohere Transcribe
 * specification.
 */
export async function createCohereTranscribeSpeechToText(
  config: CohereTranscribeSttModel,
  runtime?: WorkletRuntime
): Promise<CohereTranscribeSpeechToText> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, tokenizerPath, vadModel } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));
    const voiceDetector = scope.track(await createFsmnVoiceActivityDetector(vadModel, runtime));
    const { detectVoiceWorklet } = voiceDetector;

    const match = validateSpec(model.schema, {
      timed: cohereTranscribeTimedSpec,
      plain: cohereTranscribeSpec,
    });
    const { dims } = match;
    const [kvTensors, heads, headDim, vocabSize] = dims.constant(
      'KvTensors',
      'Heads',
      'HeadDim',
      'VocabSize'
    );
    // The encoder takes whole blocks of samples (8 mel frames each), and emits
    // one frame per block.
    const [samples] = dims.range('Samples');
    const block = samples.step;
    const maxSamples = samples.max;
    const [maxTokens] = model.execute('get_max_tokens', [], []) as [number];
    const [eosToken] = model.execute('get_eos_id', [], []) as [number];

    const lookUp = (vocabulary: typeof tokenizer, token: string): number => {
      try {
        return vocabulary.tokenToId(token);
      } catch {
        throw RnExecuTorchError(
          'LOAD_FAILED',
          `The tokenizer has no "${token}" token; is it Cohere Transcribe's?`
        );
      }
    };
    const id = (token: string) => lookUp(tokenizer, token);
    // Word timing needs the `align` method and the head's own vocabulary.
    const alignTokenizer =
      match.variant === 'timed' && config.alignmentTokenizerPath !== undefined
        ? scope.track(await wrapAsync(loadTokenizer, runtime)(config.alignmentTokenizerPath))
        : undefined;
    const [ctcClasses] = alignTokenizer ? dims.constant('CtcClasses') : [0];
    // The word-start marker alone is the CTC blank.
    const alignBlank = alignTokenizer ? lookUp(alignTokenizer, NO_SPEECH_TOKEN) : -1;
    // The blank is the head's last class. Any other tokenizer (the transcript's
    // own has the marker too) would label the frames with the wrong classes.
    if (alignTokenizer && alignBlank !== ctcClasses - 1) {
      throw RnExecuTorchError(
        'LOAD_FAILED',
        `The alignment tokenizer's "${NO_SPEECH_TOKEN}" is not the last of the model's ${ctcClasses} word timestamp classes; is it Cohere Transcribe's alignment tokenizer?`
      );
    }
    const noSpeechToken = id(NO_SPEECH_TOKEN);
    const promptHead = [
      noSpeechToken, // the decoder start token
      id('<|startofcontext|>'),
      id('<|startoftranscript|>'),
      id('<|pnc|>'),
    ];
    const modeTokens = { verbatim: id('<|verbatim|>'), clean: id('<|clean|>') };
    const languageTokens = Object.fromEntries(
      COHERE_TRANSCRIBE_LANGUAGES.map((language) => [language, id(`<|${language}|>`)])
    ) as Record<CohereTranscribeLanguage, number>;
    const autoLanguageToken = id('<|unklang|>');

    const resolvePrompt = (options?: CohereTranscribeSttOptions): number[] => {
      'worklet';
      const language = options?.language;
      // Own keys only: `toString` and the like are on every object.
      const has = (tokens: object, key: string) =>
        Object.prototype.hasOwnProperty.call(tokens, key);
      if (language !== undefined && !has(languageTokens, language)) {
        throw RnExecuTorchError(
          'INVALID_ARGUMENT',
          `Language "${language}" is not supported by Cohere Transcribe.`
        );
      }
      const mode = options?.transcriptMode ?? 'verbatim';
      if (!has(modeTokens, mode)) {
        throw RnExecuTorchError('INVALID_ARGUMENT', `Unknown transcript mode "${mode}".`);
      }
      return [
        ...promptHead,
        modeTokens[mode],
        language === undefined ? autoLanguageToken : languageTokens[language],
      ];
    };

    const tensors = [
      tensor('int64', [1]), // tPosition
      tensor('int64', [1, 1]), // tToken
      tensor('float32', [1, vocabSize]), // tLogits
      tensor('int32', [1, 1]), // tArgmax
    ] as const;
    tensors.forEach(scope.track);
    const [tPosition, tToken, tLogits, tArgmax] = tensors;

    const isCancelled = createSynchronizable(false);

    // Writes `token` at `position`; returns the logits' best next token, or
    // the best but `banned` when one is given.
    const decodeStep = (token: number, position: number, tKv: Tensor, banned?: number): number => {
      'worklet';
      tToken.setData(new BigInt64Array([BigInt(token)]));
      tPosition.setData(new BigInt64Array([BigInt(position)]));
      model.execute('decode', [tToken, tPosition, tKv], [tLogits]);
      if (banned === undefined) {
        return tLogits.through(argmax, tArgmax).getData(new Int32Array(1))[0]!;
      }
      const logits = tLogits.getData(new Float32Array(vocabSize));
      logits[banned] = -Infinity;
      let best = 0;
      for (let i = 1; i < vocabSize; i++) if (logits[i]! > logits[best]!) best = i;
      return best;
    };

    const decodePiece = (
      tKv: Tensor,
      prompt: number[],
      banFirst: boolean,
      onToken?: (token: string) => void,
      lead = ''
    ): number[] => {
      'worklet';
      let next = 0;
      prompt.forEach((token, position) => {
        const last = position === prompt.length - 1;
        next = decodeStep(token, position, tKv, last && banFirst ? noSpeechToken : undefined);
      });
      const generated: number[] = [];
      // Streamed in the context of the previous tokens: decoded alone, a
      // token loses its leading space to the decoder's `Strip`.
      let previous: Int32Array | undefined;
      let pending: number[] = [];
      let position = prompt.length;
      while (next !== eosToken && position < maxTokens) {
        if (isCancelled.getBlocking()) break;
        generated.push(next);
        // Start tokens before the first word are not streamed: alone they are
        // the "no speech" answer, which is decoded again.
        const leading = previous === undefined && pending.length === 0 && next === noSpeechToken;
        if (onToken && !leading) {
          pending.push(next);
          const text = decodeStreamed(tokenizer, previous, Int32Array.from(pending), true);
          if (text !== undefined) {
            // `lead` separates this piece from the one streamed before it.
            if (text) {
              scheduleOnRN(onToken, lead + text);
              lead = '';
            }
            previous = Int32Array.from(pending);
            pending = [];
          }
        }
        next = decodeStep(next, position, tKv);
        position++;
      }
      return generated;
    };

    // Whole blocks only: the last partial 80 ms is dropped (measured: no
    // accuracy cost), and a piece shorter than the smallest input is padded.
    const toBlocks = (audio: Float32Array): Float32Array => {
      'worklet';
      const length = Math.floor(audio.length / block) * block;
      if (length >= samples.min) return audio.slice(0, length);
      const padded = new Float32Array(samples.min);
      padded.set(audio.subarray(0, samples.min));
      return padded;
    };

    // `blocks` holds speech (the VAD found some in it).
    const transcribePiece = (
      blocks: Float32Array,
      prompt: number[],
      onToken?: (token: string) => void,
      lead = ''
    ): string => {
      'worklet';
      const frames = blocks.length / block;
      const tAudio = tensor('float32', [blocks.length], blocks);
      const tKv = tensor('float32', [kvTensors, heads, frames, headDim]);
      try {
        model.execute('encode', [tAudio], [tKv]);
        let generated = decodePiece(tKv, prompt, false, onToken, lead);
        // The model answers "no speech" with its start token alone. On quiet
        // speech that answer can edge out the first word by a hair; since the
        // VAD heard speech here, decode once more without it.
        const noSpeech = generated.every((token) => token === noSpeechToken);
        if (noSpeech && !isCancelled.getBlocking()) {
          generated = decodePiece(tKv, prompt, true, onToken, lead);
        }
        return tokenizer.decode(Int32Array.from(generated)).trim();
      } finally {
        tAudio.dispose();
        tKv.dispose();
      }
    };

    // The words to time, as written: split at whitespace, or for text written
    // without it (Chinese, Japanese) the tokenizer's pieces, as Cohere's
    // processor does.
    const splitWords = (text: string, noSpace: boolean): string[] => {
      'worklet';
      if (!noSpace) return text.split(/\s+/).filter((word) => word !== '');
      // A character outside the vocabulary is several byte-fallback pieces
      // ("<0xE6>", "<0x8D>", "<0xA8>"), which only decode together: a run of
      // them gives its characters, each one a word.
      const words: string[] = [];
      let byteRun: number[] = [];
      const closeByteRun = () => {
        if (byteRun.length === 0) return;
        words.push(...tokenizer.decode(Int32Array.from(byteRun)));
        byteRun = [];
      };
      for (const token of tokenizer.encode(text)) {
        const piece = tokenizer.idToToken(token);
        if (/^<0x[0-9A-Fa-f]{2}>$/.test(piece)) {
          byteRun.push(token);
          continue;
        }
        closeByteRun();
        words.push(piece.replace(/▁/g, ' ').replace(/^ /, ''));
      }
      closeByteRun();
      return words;
    };

    // Times the words of `text` on `blocks`, in seconds from its start.
    const alignPiece = (blocks: Float32Array, text: string, noSpace: boolean): TimedWord[] => {
      'worklet';
      const words = splitWords(text, noSpace).map((word) => ({
        text: word,
        labels: Array.from(alignTokenizer!.encode(casefold(word.normalize('NFKC')))).filter(
          (label) => label !== alignBlank
        ),
      }));
      const labels = words.flatMap((word) => word.labels);
      if (labels.length === 0) return [];
      let repeats = 0;
      for (let i = 1; i < labels.length; i++) if (labels[i] === labels[i - 1]) repeats++;
      const frames = blocks.length / block;
      // A frame per label, and one between repeated labels; for faster speech
      // each frame is split in two. Faster still, the piece goes untimed.
      const split = [1, 2].find((parts) => frames * parts >= labels.length + repeats);
      if (split === undefined) return [];
      const melFrames = frames * MEL_FRAMES_PER_BLOCK;
      const tAudio = tensor('float32', [blocks.length], blocks);
      const tCtc = tensor('float32', [frames, ctcClasses]);
      const tBoundary = tensor('float32', [melFrames, 2]);
      let ctc: Float32Array;
      let boundary: Float32Array;
      try {
        model.execute('align', [tAudio], [tCtc, tBoundary]);
        ctc = tCtc.getData(new Float32Array(frames * ctcClasses));
        boundary = tBoundary.getData(new Float32Array(melFrames * 2));
      } finally {
        tAudio.dispose();
        tCtc.dispose();
        tBoundary.dispose();
      }
      let logProbs = ctc;
      if (split === 2) {
        logProbs = new Float32Array(2 * frames * ctcClasses);
        for (let f = 0; f < frames; f++) {
          const row = ctc.subarray(f * ctcClasses, (f + 1) * ctcClasses);
          logProbs.set(row, 2 * f * ctcClasses);
          logProbs.set(row, (2 * f + 1) * ctcClasses);
        }
      }
      const path = forcedAlign(logProbs, frames * split, ctcClasses, labels, alignBlank);
      const spans = mergeTokens(path, alignBlank);
      // A span per label, unless no full path got through (scores of -inf or
      // NaN); then the piece goes untimed.
      if (spans.length !== labels.length) return [];
      // Each word from its first label's start to its last label's end, on
      // the 10 ms mel frames.
      const step = MEL_FRAMES_PER_BLOCK / split;
      const anchors: [number, number][] = [];
      const timed: string[] = [];
      let next = 0;
      for (const word of words) {
        if (word.labels.length === 0) continue;
        anchors.push([spans[next]![0] * step, spans[next + word.labels.length - 1]![1] * step]);
        timed.push(word.text);
        next += word.labels.length;
      }
      // The last word may end on the last frame: its scores are repeated once.
      const starts = new Float64Array(melFrames + 1);
      const ends = new Float64Array(melFrames + 1);
      for (let i = 0; i <= melFrames; i++) {
        const row = Math.min(i, melFrames - 1);
        starts[i] = boundary[2 * row]!;
        ends[i] = boundary[2 * row + 1]!;
      }
      const placed =
        placeWordBoundaries(
          starts,
          ends,
          anchors,
          BOUNDARY_WINDOW_FRAMES,
          BOUNDARY_PENALTY,
          MIN_WORD_FRAMES
        ) ?? anchors.map(([start, end]): [number, number] => [start, Math.min(end, melFrames)]);
      const hop = block / MEL_FRAMES_PER_BLOCK / COHERE_TRANSCRIBE_SAMPLE_RATE_HZ;
      return timed.map((word, i) => ({
        text: word,
        start: placed[i]![0] * hop,
        end: placed[i]![1] * hop,
      }));
    };

    const run = (
      audio: Float32Array,
      options: CohereTranscribeSttOptions | undefined,
      onToken: ((token: string) => void) | undefined,
      withTimestamps: boolean
    ): CohereTranscription => {
      'worklet';
      if (withTimestamps && alignTokenizer === undefined) {
        throw RnExecuTorchError(
          'INVALID_STATE',
          'Word timestamps need a model that exports `align` and the `alignmentTokenizerPath`.'
        );
      }
      isCancelled.setBlocking(false);
      const prompt = resolvePrompt(options);

      const speech = detectVoiceWorklet(audio, options?.vadOptions);
      if (speech.length === 0) return { text: '', words: [] };
      // Audio that fits the model's window goes in whole; longer audio is
      // split at pauses, its silence dropped.
      const pieces: [number, number][] =
        audio.length <= maxSamples
          ? [[0, audio.length]]
          : splitAtSpeechGaps(audio, speech, maxSamples);
      const parts: string[] = [];
      const words: TimedWord[] = [];
      for (const [start, end] of pieces) {
        if (isCancelled.getBlocking()) break;
        const blocks = toBlocks(audio.subarray(start, end));
        const lead = parts.length === 0 || isNoSpace(options?.language, parts.join('')) ? '' : ' ';
        const part = transcribePiece(blocks, prompt, onToken, lead);
        if (!part) continue;
        parts.push(part);
        if (!withTimestamps || isCancelled.getBlocking()) continue;
        const noSpace = isNoSpace(options?.language, part);
        const offset = start / COHERE_TRANSCRIBE_SAMPLE_RATE_HZ;
        for (const word of alignPiece(blocks, part, noSpace)) {
          // Times are whole 10 ms frames: rounding only removes float noise.
          const round = (t: number) => Math.round((offset + t) * 100) / 100;
          words.push({ text: word.text, start: round(word.start), end: round(word.end) });
        }
      }
      const noSpaceText = isNoSpace(options?.language, parts.join(''));
      return { text: parts.join(noSpaceText ? '' : ' ').trim(), words };
    };

    const transcribeWorklet = (
      audio: Float32Array,
      options?: CohereTranscribeSttOptions,
      onToken?: (token: string) => void
    ): string => {
      'worklet';
      return run(audio, options, onToken, false).text;
    };

    const transcribeWithTimestampsWorklet = (
      audio: Float32Array,
      options?: CohereTranscribeSttOptions,
      onToken?: (token: string) => void
    ): CohereTranscription => {
      'worklet';
      return run(audio, options, onToken, true);
    };

    const transcribe = wrapAsync(transcribeWorklet, runtime);
    const transcribeWithTimestamps = wrapAsync(transcribeWithTimestampsWorklet, runtime);
    const transcribeStop = () => isCancelled.setBlocking(true);

    // A stopped stream stays in progress until its generator has finished: its
    // last transcription and a new stream's detection would run the VAD model
    // on two threads at once.
    let isStreaming = false;
    let stopRequested = false;
    let audioBuffer = new Float32Array(0);
    let signal: (() => void) | null = null;

    const streamInsert = (audioChunk: Float32Array): void => {
      if (!isStreaming || stopRequested) return;

      const next = new Float32Array(audioBuffer.length + audioChunk.length);
      next.set(audioBuffer);
      next.set(audioChunk, audioBuffer.length);
      audioBuffer = next;
      signal?.();
      signal = null;
    };

    const streamStop = (): void => {
      if (!isStreaming) return;

      stopRequested = true;
      signal?.();
      signal = null;
    };

    async function* stream(
      options?: CohereTranscribeStreamOptions
    ): AsyncGenerator<{ committed: string; nonCommitted: string }> {
      if (isStreaming) {
        throw RnExecuTorchError('INVALID_STATE', 'Streaming is already in progress');
      }
      resolvePrompt(options);
      isStreaming = true;
      stopRequested = false;
      audioBuffer = new Float32Array(0);

      voiceDetector.resetStream();

      let isSpeaking = false;
      let currentText = '';
      let committedText = '';
      let processedLength = 0;

      const commit = () => {
        if (currentText !== '') {
          const separator =
            !committedText || isNoSpace(options?.language, committedText + currentText) ? '' : ' ';
          committedText += separator + currentText;
          currentText = '';
        }
        audioBuffer = audioBuffer.slice(processedLength);
        processedLength = 0;
      };

      try {
        while (!stopRequested) {
          if (audioBuffer.length - processedLength < STRIDE_SIZE) {
            await new Promise<void>((resolve) => (signal = resolve));
            continue;
          }

          const newSamples = audioBuffer.slice(processedLength);
          processedLength = audioBuffer.length;

          const event = voiceDetector.detectVoiceOnStream(newSamples, options?.vadOptions);
          switch (event) {
            case 'speechStart':
              isSpeaking = true;
              break;
            case 'speechEnd':
              isSpeaking = false;
              currentText = await transcribe(audioBuffer.slice(0, processedLength), options);
              commit();
              yield { committed: committedText, nonCommitted: '' };
              continue;
          }

          if (isSpeaking) {
            currentText = await transcribe(audioBuffer.slice(0, processedLength), options);
            if (processedLength >= maxSamples) commit();
            yield { committed: committedText, nonCommitted: currentText };
          } else {
            const retainSamples = Math.min(audioBuffer.length, STRIDE_SIZE);
            audioBuffer = audioBuffer.slice(audioBuffer.length - retainSamples);
            processedLength = audioBuffer.length;
            yield { committed: committedText, nonCommitted: '' };
          }
        }

        if (isSpeaking && audioBuffer.length > 0) {
          currentText = await transcribe(audioBuffer, options);
          commit();
          yield { committed: committedText, nonCommitted: '' };
        }
      } finally {
        signal = null;
        isStreaming = false;
        voiceDetector.resetStream();
        audioBuffer = new Float32Array(0);
      }
    }

    return {
      dispose,
      transcribe,
      transcribeWorklet,
      transcribeWithTimestamps,
      transcribeWithTimestampsWorklet,
      transcribeStop,
      stream,
      streamStop,
      streamInsert,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
