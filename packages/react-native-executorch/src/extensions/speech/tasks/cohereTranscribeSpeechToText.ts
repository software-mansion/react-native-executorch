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
  type VadStreamOptions,
} from './fsmnVoiceActivityDetection';
import { splitAtSpeechGaps } from '../utils/audioSplitting';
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
};

/**
 * Options for the live-streaming transcription API.
 * Extends {@link CohereTranscribeSttOptions} with optional VAD tuning.
 * @category Speech / Types
 */
export type CohereTranscribeStreamOptions = CohereTranscribeSttOptions & {
  /**
   * Fine-tuning knobs forwarded to the voice-activity detector. Omit to use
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
   * @throws {RnExecuTorchError} With code `INVALID_STATE` if streaming is
   * already in progress, or `INVALID_ARGUMENT` if the language is unsupported.
   */
  readonly stream: (
    options?: CohereTranscribeStreamOptions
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

/**
 * Loads a Cohere Transcribe model and returns a set of transcription helpers.
 * @category Speech / Tasks
 * @param config Model paths and VAD configuration. See {@link CohereTranscribeSttModel}.
 * @param runtime Optional worklet runtime thread on which to run the model
 * execution.
 * @returns A promise resolving to the instantiated
 * {@link CohereTranscribeSpeechToText} runner.
 * @throws {RnExecuTorchError} With code `LOAD_FAILED` if the model, tokenizer,
 * or VAD fails to load, or `SCHEMA_MISMATCH` if the model's schema does not
 * match the Cohere Transcribe specification.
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

    const { dims } = validateSpec(model.schema, { default: cohereTranscribeSpec });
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

    const id = (token: string) => tokenizer.tokenToId(token);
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
      if (language !== undefined && languageTokens[language] === undefined) {
        throw RnExecuTorchError(
          'INVALID_ARGUMENT',
          `Language "${language}" is not supported by Cohere Transcribe.`
        );
      }
      const mode = options?.transcriptMode ?? 'verbatim';
      if (modeTokens[mode] === undefined) {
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
      onToken?: (token: string) => void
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
        if (onToken) {
          pending.push(next);
          let text: string | undefined;
          try {
            text = decodeStreamed(tokenizer, previous, Int32Array.from(pending), true);
          } catch {
            // shortcut: the native tryDecode throws, instead of returning
            // undefined, on a byte-fallback token that ends mid-character
            // (`<0xE9>` of 鏡); wait for the rest. Drop once tryDecode is fixed.
            text = undefined;
          }
          if (text !== undefined) {
            if (text) scheduleOnRN(onToken, text);
            previous = Int32Array.from(pending);
            pending = [];
          }
        }
        next = decodeStep(next, position, tKv);
        position++;
      }
      return generated;
    };

    // `audio` holds speech (the VAD found some in it).
    const transcribePiece = (
      audio: Float32Array,
      prompt: number[],
      onToken?: (token: string) => void
    ): string => {
      'worklet';
      // Whole blocks only: the last partial 80 ms is dropped (measured: no
      // accuracy cost), and a piece shorter than the smallest input is padded.
      let length = Math.floor(audio.length / block) * block;
      if (length < samples.min) {
        const padded = new Float32Array(samples.min);
        padded.set(audio.subarray(0, samples.min));
        audio = padded;
        length = samples.min;
      }
      const frames = length / block;
      const tAudio = tensor('float32', [length], audio.subarray(0, length).slice());
      const tKv = tensor('float32', [kvTensors, heads, frames, headDim]);
      try {
        model.execute('encode', [tAudio], [tKv]);
        let generated = decodePiece(tKv, prompt, false, onToken);
        // The model answers "no speech" with its start token alone. On quiet
        // speech that answer can edge out the first word by a hair; since the
        // VAD heard speech here, decode once more without it.
        const noSpeech = generated.every((token) => token === noSpeechToken);
        if (noSpeech && !isCancelled.getBlocking()) {
          generated = decodePiece(tKv, prompt, true, onToken);
        }
        return tokenizer.decode(Int32Array.from(generated)).trim();
      } finally {
        tAudio.dispose();
        tKv.dispose();
      }
    };

    const transcribeWorklet = (
      audio: Float32Array,
      options?: CohereTranscribeSttOptions,
      onToken?: (token: string) => void
    ): string => {
      'worklet';
      isCancelled.setBlocking(false);
      const prompt = resolvePrompt(options);

      const speech = detectVoiceWorklet(audio);
      if (speech.length === 0) return '';
      // Audio that fits the model's window goes in whole; longer audio is
      // split at pauses, its silence dropped.
      const pieces: [number, number][] =
        audio.length <= maxSamples
          ? [[0, audio.length]]
          : splitAtSpeechGaps(audio, speech, maxSamples);
      const parts: string[] = [];
      for (const [start, end] of pieces) {
        if (isCancelled.getBlocking()) break;
        const part = transcribePiece(audio.subarray(start, end), prompt, onToken);
        if (part) parts.push(part);
      }
      return parts.join(' ').trim();
    };

    const transcribe = wrapAsync(transcribeWorklet, runtime);
    const transcribeStop = () => isCancelled.setBlocking(true);

    let isStreaming = false;
    let audioBuffer = new Float32Array(0);
    let signal: (() => void) | null = null;

    const streamInsert = (audioChunk: Float32Array): void => {
      if (!isStreaming) return;

      const next = new Float32Array(audioBuffer.length + audioChunk.length);
      next.set(audioBuffer);
      next.set(audioChunk, audioBuffer.length);
      audioBuffer = next;
      signal?.();
      signal = null;
    };

    const streamStop = (): void => {
      if (!isStreaming) return;

      isStreaming = false;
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
      audioBuffer = new Float32Array(0);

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
        audioBuffer = audioBuffer.slice(processedLength);
        processedLength = 0;
      };

      try {
        while (isStreaming) {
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
