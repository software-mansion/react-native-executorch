/**
 * Whisper Speech-to-Text (STT) transcription and live-streaming task pipeline.
 */

import type { WorkletRuntime } from 'react-native-worklets';
import { scheduleOnRN, createSynchronizable } from 'react-native-worklets';

import { tensor } from '../../../core/tensor';
import { loadModel, type ModelSource } from '../../../core/model';
import { wrapAsync } from '../../../core/runtime';
import { f32, i64, method, validateSpec, DynamicDim as Dyn } from '../../../core/schema';

import { argmax } from '../../../extensions/math';
import { loadTokenizer } from '../../nlp/tokenizer';
import {
  createFsmnVoiceActivityDetector,
  type FsmnVadModel,
  type VadStreamOptions,
} from './fsmnVoiceActivityDetection';
import { splitAtSpeechGaps } from '../utils/audioSplitting';
import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';

/**
 * Sample rate (Hz) Whisper models expect their input waveform to be at.
 * @category Speech / Constants
 */
export const WHISPER_SAMPLE_RATE_HZ = 16000;

const MAX_SEQ_LEN = 128; // maximum decoder output tokens per chunk
const MIN_CHUNK_SIZE = 201; // shortest audio slice (samples) the model was exported for
const CHUNK_LENGTH_SECONDS = 29; // Whisper's fixed context window length
const STRIDE_SIZE = 1 * WHISPER_SAMPLE_RATE_HZ; // minimum new samples before processing and retain-window size during silence (1s)
const BUFFER_SIZE = CHUNK_LENGTH_SECONDS * WHISPER_SAMPLE_RATE_HZ; // samples per full chunk

/**
 * Language codes supported by Whisper multilingual models. English-only
 * model variants only accept `'en'`.
 * @category Speech / Constants
 */
// prettier-ignore
export const WHISPER_LANGUAGES = [
  'en', 'zh', 'de', 'es', 'ru', 'ko', 'fr', 'ja', 'pt', 'tr',
  'pl', 'ca', 'nl', 'ar', 'sv', 'it', 'id', 'hi', 'fi', 'vi',
  'he', 'uk', 'el', 'ms', 'cs', 'ro', 'da', 'hu', 'ta', 'no',
  'th', 'ur', 'hr', 'bg', 'lt', 'la', 'mi', 'ml', 'cy', 'sk',
  'te', 'fa', 'lv', 'bn', 'sr', 'az', 'sl', 'kn', 'et', 'mk',
  'br', 'eu', 'is', 'hy', 'ne', 'mn', 'bs', 'kk', 'sq', 'sw',
  'gl', 'mr', 'pa', 'si', 'km', 'sn', 'yo', 'so', 'af', 'oc',
  'ka', 'be', 'tg', 'sd', 'gu', 'am', 'yi', 'lo', 'uz', 'fo',
  'ht', 'ps', 'tk', 'nn', 'mt', 'sa', 'lb', 'my', 'bo', 'tl',
  'mg', 'as', 'tt', 'haw', 'ln', 'ha', 'ba', 'jw', 'su', 'yue'
] as const;

/**
 * Union type of all language codes supported by Whisper. Derived from
 * {@link WHISPER_LANGUAGES}.
 * @category Speech / Types
 */
export type WhisperLanguage = (typeof WHISPER_LANGUAGES)[number];

/**
 * Options passed to a single transcription call.
 * @category Speech / Types
 */
export type WhisperSttOptions<L extends WhisperLanguage = WhisperLanguage> = {
  /**
   * Whisper language code of the spoken audio. Must be one of
   * the {@link WhisperLanguage} values declared in the model's
   * `supportedLanguages` list.
   */
  readonly language: L;
};

/**
 * Options for the live-streaming transcription API.
 * Extends {@link WhisperSttOptions} with optional VAD tuning.
 * @category Speech / Types
 */
export type WhisperStreamOptions<L extends WhisperLanguage = WhisperLanguage> =
  WhisperSttOptions<L> & {
    /**
     * Fine-tuning knobs forwarded to the voice-activity detector. Omit to use
     * built-in defaults.
     */
    readonly vadOptions?: VadStreamOptions;
  };

/**
 * Paths and metadata required to instantiate a Whisper speech-to-text model.
 * @category Speech / Types
 */
export type WhisperSttModel<L extends WhisperLanguage = WhisperLanguage> = {
  /** Pipeline tag, which tells {@link useSpeechToText} which runner to build. */
  readonly name?: 'whisper';
  /** Local path or remote URL of the `.pte` model. */
  readonly modelPath: ModelSource;
  /** Local path or remote URL of the tokenizer file. */
  readonly tokenizerPath: string;
  /** List of supported language codes for this model. */
  readonly supportedLanguages: readonly L[];
  /** VAD model configuration used for speech segmentation. */
  readonly vadModel: FsmnVadModel;
};

/**
 * Whisper speech-to-text task runner.
 * @category Speech / Types
 * @typeParam L The language type accepted by the model.
 */
export type WhisperSpeechToText<L extends WhisperLanguage = WhisperLanguage> = {
  /**
   * Releases all allocated native resources.
   */
  readonly dispose: () => void;

  /**
   * Asynchronously transcribes a pre-recorded mono waveform sampled at
   * {@link WHISPER_SAMPLE_RATE_HZ}. Audio of any length is accepted; long
   * recordings are split at pauses the VAD finds into pieces of at most
   * 29 s, and silence is skipped.
   * @param audio Raw 16 kHz mono PCM audio samples (Float32Array).
   * @param options Transcription options. See {@link WhisperSttOptions}.
   * @param onToken Optional callback fired on the RN thread for each decoded
   * token.
   * @returns A promise resolving to the full transcript string.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if the language is
   * unsupported, `RESOURCE_BUSY` if the model is in use, or `RESOURCE_DISPOSED`
   * if disposed.
   */
  readonly transcribe: (
    audio: Float32Array,
    options: WhisperSttOptions<L>,
    onToken?: (token: string) => void
  ) => Promise<string>;

  /**
   * Synchronous version of {@link transcribe} to be executed directly on the
   * caller or worklet thread.
   */
  readonly transcribeWorklet: (
    audio: Float32Array,
    options: WhisperSttOptions<L>,
    onToken?: (token: string) => void
  ) => string;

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
   * @param options Stream options (language and optional VAD tuning).
   * See {@link WhisperStreamOptions}.
   * @returns An AsyncGenerator yielding transcript updates.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if the language is
   * unsupported, `RESOURCE_BUSY` if the model is in use, or `RESOURCE_DISPOSED`
   * if disposed.
   */
  readonly stream: (
    options: WhisperStreamOptions<L>
  ) => AsyncGenerator<{ committed: string; nonCommitted: string }>;

  /**
   * Signals the {@link stream} generator to finalize the current segment and
   * return. Safe to call even when streaming is not active.
   */
  readonly streamStop: () => void;

  /**
   * Appends a new PCM chunk to the live streaming buffer consumed by
   * {@link stream}. Ignored when streaming is not active.
   * @param audioChunk The newly captured audio samples (16 kHz mono Float32
   * PCM).
   */
  readonly streamInsert: (audioChunk: Float32Array) => void;
};

/**
 * Loads a Whisper model and returns a set of transcription helpers.
 * @category Speech / Tasks
 * @typeParam L Supported language codes constraint.
 * @param config Model paths, supported-language metadata, and VAD
 * configuration.
 * See {@link WhisperSttModel}.
 * @param runtime Optional worklet runtime thread on which to run the model
 * execution.
 * @returns A promise resolving to the instantiated {@link WhisperSpeechToText}
 * runner.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if the model, tokenizer,
 * or VAD fails to load, or `SCHEMA_MISMATCH` if model schemas do not match the
 * Whisper specification.
 */
export async function createWhisperSpeechToText<L extends WhisperLanguage = WhisperLanguage>(
  config: WhisperSttModel<L>,
  runtime?: WorkletRuntime
): Promise<WhisperSpeechToText<L>> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const { modelPath, tokenizerPath, supportedLanguages, vadModel } = config;
    const model = scope.track(await wrapAsync(loadModel, runtime)(modelPath));
    const tokenizer = scope.track(await wrapAsync(loadTokenizer, runtime)(tokenizerPath));
    const voiceDetector = scope.track(await createFsmnVoiceActivityDetector(vadModel, runtime));
    const { detectVoiceWorklet } = voiceDetector;

    const eotToken = tokenizer.tokenToId('<|endoftext|>')!;
    const isEnglishOnly = supportedLanguages.length === 1 && supportedLanguages[0] === 'en';

    const { dims } = validateSpec(model.schema, {
      default: {
        ...method(
          'encode', // prettier-ignore
          [f32(Dyn('T_audio'))], // Internally, model always pads audio to the maximum duration.
          [f32(1, 'SeqLen', 'StateDim')]
        ),
        ...method(
          'decode',
          [i64(1, 1), i64(1), f32(1, 'SeqLen', 'StateDim')],
          [f32(1, 1, 'VocabSize')]
        ),
      },
    });

    const [seqLen, stateDim] = dims.constant('SeqLen', 'StateDim');

    const tensors = [
      tensor('int64', [1]), // tPosition
      tensor('int64', [1, 1]), // tToken
      tensor('int32', [1, 1, 1]), // tArgmax
      tensor('float32', [1, seqLen, stateDim]), //tEncodings
      tensor('float32', [1, 1, tokenizer.getVocabSize()]), // tLogits
    ] as const;

    tensors.forEach(scope.track);

    const [tPosition, tToken, tArgmax, tEncodings, tLogits] = tensors;
    const isCancelled = createSynchronizable(false);

    const decode = (token: number, position: number): number => {
      'worklet';
      tPosition.setData(new BigInt64Array([BigInt(position)]));
      tToken.setData(new BigInt64Array([BigInt(token)]));
      model.execute('decode', [tToken, tPosition, tEncodings], [tLogits]);
      return tLogits.through(argmax, tArgmax).getData(new Int32Array(1))[0]!;
    };

    // `stream` passes its options through, so the speech check below follows
    // the same `vadOptions` as the detection that started the transcription.
    const transcribeWorklet = (
      audio: Float32Array,
      options: WhisperStreamOptions<L>,
      onToken?: (token: string) => void
    ): string => {
      'worklet';
      isCancelled.setBlocking(false);

      const promptTokenStrings = isEnglishOnly
        ? ['<|startoftranscript|>', '<|notimestamps|>']
        : [
            '<|startoftranscript|>',
            `<|${options.language}|>`,
            '<|transcribe|>',
            '<|notimestamps|>',
          ];

      if (!isEnglishOnly && tokenizer.tokenToId(`<|${options.language}|>`) === undefined) {
        throw RnExecuTorchError(
          'INVALID_ARGUMENT',
          `Language "${options.language}" is not recognized.`
        );
      }
      const promptTokens = promptTokenStrings.map((token) => tokenizer.tokenToId(token));
      const maxNewTokens = MAX_SEQ_LEN - promptTokens.length;

      let text = '';
      const speech = detectVoiceWorklet(audio, options.vadOptions);

      for (const [start, end] of splitAtSpeechGaps(audio, speech, BUFFER_SIZE)) {
        if (isCancelled.getBlocking()) break;

        const audioChunk = audio.slice(start, end);
        if (audioChunk.length < MIN_CHUNK_SIZE) continue;

        const tAudioInput = tensor('float32', [audioChunk.length], audioChunk);
        try {
          model.execute('encode', [tAudioInput], [tEncodings]);
        } finally {
          tAudioInput.dispose();
        }

        let nextToken = eotToken;
        let position = promptTokens.length;
        promptTokens.forEach((token, pos) => (nextToken = decode(token, pos)));

        const generated: number[] = [];
        while (generated.length < maxNewTokens && nextToken !== eotToken) {
          if (isCancelled.getBlocking()) break;

          generated.push(nextToken);
          if (onToken) scheduleOnRN(onToken, tokenizer.decode(Int32Array.of(nextToken)));
          nextToken = decode(nextToken, position);
          position++;
        }

        text += tokenizer.decode(Int32Array.from(generated));
      }

      return text.trim();
    };

    const transcribe = wrapAsync(transcribeWorklet, runtime);
    const transcribeStop = () => isCancelled.setBlocking(true);

    // The stream being fed. Each `stream` call owns its audio and its wake-up,
    // so one that was stopped cannot go on with the stream started after it.
    type StreamState = { audioBuffer: Float32Array; signal: (() => void) | null };
    let live: StreamState | null = null;

    const streamInsert = (audioChunk: Float32Array): void => {
      if (!live) return;

      const next = new Float32Array(live.audioBuffer.length + audioChunk.length);
      next.set(live.audioBuffer);
      next.set(audioChunk, live.audioBuffer.length);
      live.audioBuffer = next;
      live.signal?.();
      live.signal = null;
    };

    const streamStop = (): void => {
      const stopped = live;
      if (!stopped) return;

      live = null;
      stopped.signal?.();
      stopped.signal = null;
    };

    async function* stream(
      options: WhisperStreamOptions<L>
    ): AsyncGenerator<{ committed: string; nonCommitted: string }> {
      if (live) {
        throw RnExecuTorchError('INVALID_STATE', 'Streaming is already in progress');
      }
      const own: StreamState = { audioBuffer: new Float32Array(0), signal: null };
      live = own;

      voiceDetector.resetStream();

      let isSpeaking = false;
      let currentText = '';
      let committedText = '';
      let processedLength = 0;

      const commit = () => {
        if (currentText !== '') {
          committedText += (committedText ? ' ' : '') + currentText;
          currentText = '';
        }
        own.audioBuffer = own.audioBuffer.slice(processedLength);
        processedLength = 0;
      };

      try {
        while (live === own) {
          if (own.audioBuffer.length - processedLength < STRIDE_SIZE) {
            await new Promise<void>((resolve) => (own.signal = resolve));
            continue;
          }

          const newSamples = own.audioBuffer.slice(processedLength);
          processedLength = own.audioBuffer.length;

          const event = voiceDetector.detectVoiceOnStream(newSamples, options.vadOptions);
          switch (event) {
            case 'speechStart':
              isSpeaking = true;
              break;
            case 'speechEnd':
              isSpeaking = false;
              currentText = await transcribe(own.audioBuffer.slice(0, processedLength), options);
              commit();
              yield { committed: committedText, nonCommitted: '' };
              continue;
          }

          if (isSpeaking) {
            currentText = await transcribe(own.audioBuffer.slice(0, processedLength), options);
            if (processedLength >= BUFFER_SIZE) commit();
            yield { committed: committedText, nonCommitted: currentText };
          } else {
            const retainSamples = Math.min(own.audioBuffer.length, STRIDE_SIZE);
            own.audioBuffer = own.audioBuffer.slice(own.audioBuffer.length - retainSamples);
            processedLength = own.audioBuffer.length;
            yield { committed: committedText, nonCommitted: '' };
          }
        }

        if (isSpeaking && own.audioBuffer.length >= MIN_CHUNK_SIZE) {
          currentText = await transcribe(own.audioBuffer, options);
          commit();
          yield { committed: committedText, nonCommitted: '' };
        }
      } finally {
        own.signal = null;
        if (live === own) live = null;
        // The detector's state belongs to the stream started since, if any.
        if (!live) voiceDetector.resetStream();
      }
    }

    return {
      dispose,
      transcribe,
      transcribeWorklet,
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
