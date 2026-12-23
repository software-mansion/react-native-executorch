/**
 * One driver per task pipeline.
 *
 * A driver is everything the runner needs that a registry entry cannot tell it:
 * which factory builds the pipeline and which call to time. It is written once
 * per task rather than once per variant, because every variant of a task is
 * driven identically — only the weights differ. `src/suite.ts` joins these
 * against the registry's variant list, which is what lets hundreds of published
 * variants be covered without hand-written cases going stale.
 *
 * Every driver feeds an input from `src/inputs.ts`, never a device photo or a
 * recorded clip, so a run on a Pixel and a run on an iPhone measure the same
 * work. See `BENCHMARK_SPEC.md`. The optional `quality` hook is the exception:
 * it runs once, untimed, on the real inputs in `src/quality.ts`.
 */

import {
  createClassifier,
  createCohereTranscribeSpeechToText,
  createColbertEmbedder,
  createD1DecisionMaker,
  createDepthEstimator,
  createFsmnVoiceActivityDetector,
  createImageEmbedder,
  createInpainter,
  createInstanceSegmenter,
  createKeypointDetector,
  createKokoroTextToSpeech,
  createLLMTranslator,
  createMarianTranslator,
  createObjectDetector,
  createPaddleOcr,
  createPrivacyFilter,
  createReverbTextToSpeech,
  createSdxsTextToImage,
  createSemanticSegmenter,
  createStyleTransfer,
  createSupertonicTextToSpeech,
  createTextEmbedder,
  createGemmaEmbedder,
  createVersorTranslator,
  createWhisperSpeechToText,
  createQwen3AsrSpeechToText,
  createResourceScope,
  defaultWorkletRuntime,
  llm as llmApi,
  nlp as nlpApi,
  wrapAsync,
  type DecisionMaker,
  type LLMModel,
  type LLMTranslator,
  type LLMTranslatorModel,
  type MarianTranslator,
  type MarianTranslatorModel,
  type VersorTranslator,
  type VersorTranslatorModel,
  FSMN_VAD_SAMPLE_RATE_HZ,
  WHISPER_SAMPLE_RATE_HZ,
} from 'react-native-executorch';

import RNBlobUtil from 'react-native-blob-util';

import {
  DECISION_PROMPT,
  IMAGE_512,
  IMAGE_640,
  INPAINTING_MASK,
  llmLongPrompt,
  LLM_MAX_NEW_TOKENS,
  LLM_PROMPT,
  SAMPLE_PII_TEXT,
  SAMPLE_TEXT,
  SDXS_PROMPT,
  SDXS_SEED,
  syntheticWaveform,
  TRANSLATION_TEXT,
  TTS_TEXT,
} from './inputs';
import type { SuiteName } from './config';
import {
  audioSummary,
  COLBERT_TEXTS,
  cosine,
  EMBEDDING_TEXTS,
  labelMap,
  poolMap,
  SPEECH_REFERENCE,
  thumbnail,
  top,
  vector,
  xyxy,
  type QualityInputs,
  type QualitySummary,
} from './quality';
import type { RegistryVariant } from './registry';

const VAD_WAVEFORM = syntheticWaveform(10, FSMN_VAD_SAMPLE_RATE_HZ);
const WHISPER_WAVEFORM = syntheticWaveform(10, WHISPER_SAMPLE_RATE_HZ);

/** Prefill samples per prompt length, keyed by a stable name. */
export type PrefillSweep = Record<
  string,
  { readonly tokens: number; readonly samplesMs: number[] }
>;

/** Prompt lengths, in words, the prefill sweep times: about 130 and 1,000 tokens. */
const LLM_PREFILL_WORDS = { short: 100, long: 750 } as const;
/** Timed prefills per length, after one untimed one that pays first-shape costs. */
const LLM_PREFILL_REPEATS = 3;
/** Prompt lengths the memory pass cycles through; 0 is the timed pass's prompt. */
const LLM_MEMORY_WORDS = [0, 100, 250, 500, 750] as const;
/** Tokens decoded per memory-pass iteration: enough to touch the decode path. */
const LLM_MEMORY_NEW_TOKENS = 8;

/** Anything a pipeline factory returns: the runner only needs to release it. */
export interface Disposable {
  dispose: () => void;
}

export interface Driver<TInstance extends Disposable = any> {
  /** Builds the pipeline from a config whose URLs are already local paths. */
  readonly create: (config: any) => Promise<TInstance>;
  /** Where the timing is taken. `async` pipelines pay a thread hop per call. */
  readonly mode?: 'worklet' | 'async';
  /** Builds the worklet to time. Returns the iteration's workload size. */
  readonly run?: (instance: TInstance) => () => number;
  /** Builds the RN-thread call to time, for pipelines with no worklet entry. */
  readonly runAsync?: (instance: TInstance) => () => Promise<number>;
  /**
   * Extra per-task numbers, read once after the timed pass. Used by the LLM
   * driver for time-to-first-token and tokens per second, which a single
   * wall-clock figure cannot express.
   */
  readonly detail?: (instance: TInstance) => Record<string, number> | undefined;
  /**
   * Prefill timed at fixed prompt lengths, after the timed pass. The main
   * pass uses one short prompt so the decode rate stays readable, which hides
   * a prefill regression that only shows at hundreds of tokens.
   */
  readonly prefillSweep?: (instance: TInstance) => Promise<PrefillSweep>;
  /**
   * Replaces `runAsync` in the memory pass. The LLM driver varies the prompt
   * length there, since a runtime that keeps memory per prompt shape looks flat
   * when every iteration repeats one shape.
   */
  readonly memoryRunAsync?: (instance: TInstance) => () => Promise<number>;
  /**
   * Describes the output on real inputs, once per case and outside the timed
   * passes. See `src/quality.ts`.
   */
  readonly quality?: (instance: TInstance, inputs: QualityInputs) => Promise<QualitySummary>;
  /** Free-text caveat recorded with every result this driver produces. */
  readonly note?: string;
}

const detections = (results: readonly any[]) =>
  top(results).map((result) => ({
    label: String(result.label),
    confidence: Math.round(result.confidence * 1000) / 1000,
    box: xyxy(result.box),
  }));

const classification: Driver = {
  create: createClassifier,
  run: (instance) => () => {
    'worklet';
    return instance.classifyWorklet(IMAGE_512, { topk: 5 }).length;
  },
  quality: async (instance, { photo512 }) => ({
    kind: 'labels',
    top: (await instance.classify(photo512, { topk: 5 })).map((result: any) => ({
      label: String(result.label),
      confidence: Math.round(result.confidence * 1000) / 1000,
    })),
  }),
};

const styleTransfer: Driver = {
  create: createStyleTransfer,
  run: (instance) => () => {
    'worklet';
    return instance.transferStyleWorklet(IMAGE_512).width;
  },
  quality: async (instance, { photo512 }) => ({
    kind: 'image',
    thumbnail: thumbnail(await instance.transferStyle(photo512)),
  }),
};

const semanticSegmentation: Driver = {
  create: createSemanticSegmenter,
  run: (instance) => () => {
    'worklet';
    return instance.segmentWorklet(IMAGE_512).buffer.width;
  },
  quality: async (instance, { photo512 }) => {
    const { buffer, colormap } = await instance.segment(photo512);
    return { kind: 'segmentation', ...labelMap(buffer, colormap) };
  },
};

const objectDetection: Driver = {
  create: createObjectDetector,
  run: (instance) => () => {
    'worklet';
    return instance.detectObjectsWorklet(IMAGE_640).length;
  },
  quality: async (instance, { photo640 }) => ({
    kind: 'detections',
    detections: detections(await instance.detectObjects(photo640)),
  }),
};

const keypointDetection: Driver = {
  create: createKeypointDetector,
  run: (instance) => () => {
    'worklet';
    return instance.detectKeypointsWorklet(IMAGE_512).length;
  },
  quality: async (instance, { photo512 }) => ({
    kind: 'detections',
    detections: top(await instance.detectKeypoints(photo512), 5).map((result: any) => ({
      label: 'keypoints',
      confidence: Math.round(result.confidence * 1000) / 1000,
      box: xyxy(result.box),
      landmarks: Object.fromEntries(
        Object.entries(result.landmarks).map(([name, point]: [string, any]) => [
          name,
          [Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10],
        ])
      ),
    })),
  }),
};

const instanceSegmentation: Driver = {
  create: createInstanceSegmenter,
  run: (instance) => () => {
    'worklet';
    return instance.segmentInstancesWorklet(IMAGE_640).length;
  },
  quality: async (instance, { photo640 }) => {
    const results: any[] = top(await instance.segmentInstances(photo640));
    return {
      kind: 'detections',
      detections: detections(results).map((entry, index) => ({
        ...entry,
        maskArea: results[index].mask.data.reduce(
          (sum: number, value: number) => sum + (value > 0 ? 1 : 0),
          0
        ),
      })),
    };
  },
  // FastSAM pairs a 0.5 confidence threshold with an IoU of 0.9, which
  // suppresses almost nothing: on a textured synthetic image nearly every
  // candidate survives and each materialises a full 640x640 mask in JS. Its
  // pipeline figure is dominated by that post-processing, not by inference, so
  // read its `execute.*` rows instead.
  note: 'post-processing is mask-bound; read Execute %',
};

const imageEmbeddings: Driver = {
  create: createImageEmbedder,
  run: (instance) => () => {
    'worklet';
    return instance.embedWorklet(IMAGE_512).length;
  },
  quality: async (instance, { photo512 }) => ({
    kind: 'embedding',
    vector: vector(await instance.embed(photo512)),
  }),
};

const textEmbeddings: Driver = {
  create: createTextEmbedder,
  run: (instance) => () => {
    'worklet';
    return instance.embedWorklet(SAMPLE_TEXT).length;
  },
  quality: async (instance) => {
    const anchor = await instance.embed(EMBEDDING_TEXTS.anchor);
    return {
      kind: 'embedding',
      vector: vector(anchor),
      paraphrase: cosine(anchor, await instance.embed(EMBEDDING_TEXTS.paraphrase)),
      unrelated: cosine(anchor, await instance.embed(EMBEDDING_TEXTS.unrelated)),
    };
  },
};

const decisionMaking: Driver<DecisionMaker> = {
  create: createD1DecisionMaker,
  run: (instance) => () => {
    'worklet';
    const result = instance.decideWorklet({ ...DECISION_PROMPT, image: IMAGE_512 });
    return Object.keys(result.probabilities).length;
  },
  quality: async (instance, { photo512 }) => {
    const { probabilities } = await instance.decide({ ...DECISION_PROMPT, image: photo512 });
    return {
      kind: 'labels',
      top: Object.entries(probabilities)
        .map(([label, confidence]) => ({ label, confidence }))
        .sort((a, b) => b.confidence - a.confidence),
    };
  },
  note: 'Image classification with four choices, including image encoding.',
};

// Timed on text only, like the text embedders; the image and audio paths
// run in the quality check.
const gemmaEmbeddings: Driver = {
  create: createGemmaEmbedder,
  run: (instance) => () => {
    'worklet';
    return instance.embedWorklet(SAMPLE_TEXT).length;
  },
  quality: async (instance, { photo512, speech }) => {
    const anchor = await instance.embed(EMBEDDING_TEXTS.anchor);
    return {
      kind: 'embedding',
      vector: vector(anchor),
      paraphrase: cosine(anchor, await instance.embed(EMBEDDING_TEXTS.paraphrase)),
      unrelated: cosine(anchor, await instance.embed(EMBEDDING_TEXTS.unrelated)),
      image: vector(await instance.embed([{ kind: 'image', image: photo512 }])),
      audio: vector(await instance.embed([{ kind: 'audio', samples: speech }])),
    };
  },
  note: 'timed on text; image and audio run only in the quality check',
};

const depthEstimation: Driver = {
  create: createDepthEstimator,
  run: (instance) => () => {
    'worklet';
    return instance.estimateDepthWorklet(IMAGE_512).data.length;
  },
  quality: async (instance, { photo512 }) => {
    const depth = await instance.estimateDepth(photo512);
    return { kind: 'map', map: poolMap(depth.data, depth.width, depth.height) };
  },
};

const inpainting: Driver = {
  create: createInpainter,
  run: (instance) => () => {
    'worklet';
    return instance.inpaintWorklet(IMAGE_512, INPAINTING_MASK).data.length;
  },
  quality: async (instance, { photo512 }) => ({
    kind: 'image',
    thumbnail: thumbnail(await instance.inpaint(photo512, INPAINTING_MASK)),
  }),
};

const colbertEmbeddings: Driver = {
  create: createColbertEmbedder,
  run: (instance) => () => {
    'worklet';
    return instance.embedWorklet(SAMPLE_TEXT, 'document').numTokens;
  },
  quality: async (instance) => {
    const query = await instance.embed(COLBERT_TEXTS.query, 'query');
    const score = async (text: string) =>
      Math.round(instance.maxSim(query, await instance.embed(text, 'document')) * 1e4) / 1e4;
    return {
      kind: 'scores',
      relevant: await score(COLBERT_TEXTS.relevant),
      unrelated: await score(COLBERT_TEXTS.unrelated),
    };
  },
};

const privacyFilter: Driver = {
  create: createPrivacyFilter,
  run: (instance) => () => {
    'worklet';
    return instance.detectPiiWorklet(SAMPLE_PII_TEXT).length;
  },
  quality: async (instance) => ({
    kind: 'spans',
    spans: (await instance.detectPii(SAMPLE_PII_TEXT)).map((entity: any) => ({
      label: String(entity.label),
      text: entity.text,
    })),
  }),
};

const voiceActivityDetection: Driver = {
  create: createFsmnVoiceActivityDetector,
  run: (instance) => () => {
    'worklet';
    return instance.detectVoiceWorklet(VAD_WAVEFORM).length;
  },
  quality: async (instance, { speech }) => ({
    kind: 'segments',
    durationS: speech.length / FSMN_VAD_SAMPLE_RATE_HZ,
    segments: (await instance.detectVoice(speech)).map((segment: any) => [
      Math.round(segment.start * 100) / 100,
      Math.round(segment.end * 100) / 100,
    ]),
  }),
};

/**
 * Transcribes the clip, its quiet copy and the LibriSpeech set. The set is what
 * resolves a WER change below a few points; one 22-word clip moves 4.5 points
 * per word.
 * @param instance The loaded speech-to-text pipeline.
 * @param inputs The served quality inputs.
 * @param inputs.speech The clip.
 * @param inputs.speechQuiet The clip at a peak of 0.004.
 * @param inputs.librispeech The LibriSpeech utterances.
 * @returns The transcript summary.
 */
const transcriptQuality = async (
  instance: any,
  { speech, speechQuiet, librispeech }: QualityInputs
) => {
  // Cohere Transcribe returns the text with its timed words.
  const transcribe = async (audio: Float32Array): Promise<string> => {
    const result = await instance.transcribe(audio, { language: 'en' });
    return typeof result === 'string' ? result : result.text;
  };
  const corpus: { id: string; text: string; reference: string }[] = [];
  for (const utterance of librispeech) {
    corpus.push({
      id: utterance.id,
      text: await transcribe(utterance.audio),
      reference: utterance.text,
    });
  }
  return {
    kind: 'transcript',
    text: await transcribe(speech),
    reference: SPEECH_REFERENCE,
    quietText: await transcribe(speechQuiet),
    corpus,
  };
};

const speechToText: Driver = {
  create: createWhisperSpeechToText,
  run: (instance) => () => {
    'worklet';
    return instance.transcribeWorklet(WHISPER_WAVEFORM, { language: 'en' }).length;
  },
  quality: transcriptQuality,
  // The synthetic waveform is voice-shaped but is not speech, so the decoder
  // emits far fewer tokens than a real clip would and the pipeline figure is
  // dominated by the encoder. The comparator invalidates the pipeline number
  // outright if the transcript length moves between runs.
  note: 'decode length is input-dependent; read Execute %',
};

const qwen3AsrSpeechToText: Driver = {
  create: createQwen3AsrSpeechToText,
  run: (instance) => () => {
    'worklet';
    return instance.transcribeWorklet(WHISPER_WAVEFORM, { language: 'en' }).length;
  },
  quality: transcriptQuality,
  note: speechToText.note,
};

const cohereTranscribeSpeechToText: Driver = {
  create: createCohereTranscribeSpeechToText,
  run: (instance) => () => {
    'worklet';
    return instance.transcribeWorklet(WHISPER_WAVEFORM, { language: 'en' }).text.length;
  },
  quality: transcriptQuality,
  note: speechToText.note,
};

const ocr: Driver = {
  create: createPaddleOcr,
  run: (instance) => () => {
    'worklet';
    return instance.recognizeCharactersWorklet(IMAGE_640).length;
  },
  quality: async (instance, { photo640 }) => ({
    kind: 'texts',
    texts: (await instance.recognizeCharacters(photo640)).map((entry: any) => entry.text),
  }),
  note: 'recognizer cost scales with the regions the detector finds',
};

const textToImage: Driver = {
  create: createSdxsTextToImage,
  run: (instance) => () => {
    'worklet';
    return instance.generateWorklet(SDXS_PROMPT, SDXS_SEED).width;
  },
  quality: async (instance) => ({
    kind: 'image',
    thumbnail: thumbnail(await instance.generate(SDXS_PROMPT, SDXS_SEED)),
  }),
};

/**
 * Picks the voice a text-to-speech case synthesises with.
 *
 * Sorted rather than taken in declaration order: the voice changes how much
 * audio comes out, so two devices picking different voices would be timing
 * different amounts of vocoder work. Sorting makes the choice a property of the
 * voice set, not of the order the registry happens to list it in.
 * @param voices The config's voice map.
 * @returns The chosen voice key.
 * @throws {Error} When the config publishes no voices at all.
 */
function firstVoice(voices: Record<string, string> | undefined): string {
  const names = Object.keys(voices ?? {}).sort();
  if (names.length === 0) throw new Error('text-to-speech config publishes no voices');
  return names[0]!;
}

const ttsQuality = async (instance: any): Promise<QualitySummary> => {
  const chunks = [];
  for await (const chunk of instance.synthesize()) chunks.push(chunk);
  return { kind: 'audio', ...audioSummary(chunks) };
};

const supertonicTts: Driver = {
  create: async (config) => {
    const tts = await createSupertonicTextToSpeech(config);
    const voiceStyle = firstVoice(config.voiceStyles);
    return {
      dispose: tts.dispose,
      synthesize: () => tts.synthesize(TTS_TEXT, { voiceStyle }),
      voice: voiceStyle,
    };
  },
  mode: 'async',
  runAsync: (instance) => async () => {
    let samples = 0;
    for await (const chunk of instance.synthesize()) samples += chunk.audio.length;
    return samples;
  },
  quality: ttsQuality,
  // Four sub-models with JS-thread orchestration between chunks: no synchronous
  // entry point to time.
  note: 'timed on the RN thread; includes per-chunk thread hops',
};

const kokoroTts: Driver = {
  create: async (config) => {
    const tts = await createKokoroTextToSpeech(config);
    const voice = firstVoice(config.voices);
    return {
      dispose: tts.dispose,
      synthesize: () => tts.synthesize(TTS_TEXT, { voice }),
      voice,
    };
  },
  mode: 'async',
  runAsync: (instance) => async () => {
    let samples = 0;
    for await (const chunk of instance.synthesize()) samples += chunk.audio.length;
    return samples;
  },
  quality: ttsQuality,
  note: 'timed on the RN thread; includes per-chunk thread hops',
};

const reverbTts: Driver = {
  create: async (config) => {
    const tts = await createReverbTextToSpeech<string>(config);
    const voice = firstVoice(config.voices);
    return {
      dispose: tts.dispose,
      synthesize: () => tts.synthesize(TTS_TEXT, { voice, language: 'en' }),
      voice,
    };
  },
  mode: 'async',
  runAsync: (instance) => async () => {
    let samples = 0;
    for await (const chunk of instance.synthesize()) samples += chunk.audio.length;
    return samples;
  },
  quality: ttsQuality,
  note: 'timed on the RN thread; includes per-chunk thread hops',
};

type LLMBenchmarkInstance = Disposable & {
  readonly runner: llmApi.LLMRunner;
  readonly preprocessor: llmApi.ChatPreprocessor;
};

/**
 * Benchmarks independent, fixed-length generations from the same chat prompt.
 *
 * A chat session retains conversation history even with `resetOnTurn`, which
 * resets only its KV cache. Use the runner directly so every iteration starts
 * with an empty cache and exactly one user message.
 * @returns The driver with the latest generation's prefill and decode stats.
 */
function llmDriver(): Driver<LLMBenchmarkInstance> {
  let lastTtftMs = 0;
  let lastPrefillMs = 0;
  let lastPromptTokens = 0;

  return {
    create: async (config: LLMModel) => {
      const scope = createResourceScope();
      try {
        const text = await RNBlobUtil.fs.readFile(config.tokenizerConfigPath, 'utf8');
        const { chatTemplate, bosToken, eosToken } = llmApi.parseTokenizerConfig(JSON.parse(text));
        const preprocessor = scope.track(
          llmApi.createChatPreprocessor({
            chatTemplate,
            bosToken,
            eosToken,
            modalities: config.modalities,
            preprocessorConfig: config.preprocessorConfig,
          })
        );
        const runner = scope.track(
          await llmApi.createLLMRunner(config.modelPath, config.tokenizerPath, config.modalities)
        );
        return { runner, preprocessor, dispose: scope.dispose };
      } catch (error) {
        scope.dispose();
        throw error;
      }
    },
    mode: 'async',
    runAsync: ({ runner, preprocessor }) => {
      let expectedPromptTokens: number | undefined;
      return async () => {
        const prompt = preprocessor.process([{ role: 'user', content: LLM_PROMPT }], 1);
        try {
          const stats = await wrapAsync((input: llmApi.Prompt) => {
            'worklet';
            runner.reset();
            const started = performance.now();
            let timeToFirstTokenMs = -1;
            const generation = runner.generate(
              input,
              {
                maxNewTokens: LLM_MAX_NEW_TOKENS,
                temperature: 0,
                ignoreEos: true,
              },
              () => {
                if (timeToFirstTokenMs < 0) timeToFirstTokenMs = performance.now() - started;
              }
            );
            return { ...generation, timeToFirstTokenMs };
          }, defaultWorkletRuntime)(prompt);
          if (
            stats.numTokens !== LLM_MAX_NEW_TOKENS ||
            (expectedPromptTokens !== undefined && stats.prefill.numTokens !== expectedPromptTokens)
          ) {
            throw new Error(
              'LLM benchmark workload changed: expected a fixed prompt and 64 generated tokens'
            );
          }
          expectedPromptTokens = stats.prefill.numTokens;
          lastTtftMs = stats.timeToFirstTokenMs;
          lastPrefillMs = stats.prefill.durationMs;
          lastPromptTokens = stats.prefill.numTokens;
          return stats.numTokens;
        } finally {
          preprocessor.clear();
        }
      };
    },
    detail: () => ({
      timeToFirstTokenMs: Math.round(lastTtftMs * 1000) / 1000,
      prefillMs: lastPrefillMs,
      promptTokens: lastPromptTokens,
    }),
    prefillSweep: async ({ runner, preprocessor }) => {
      const sweep: PrefillSweep = {};
      for (const [name, words] of Object.entries(LLM_PREFILL_WORDS)) {
        const prompt = preprocessor.process([{ role: 'user', content: llmLongPrompt(words) }], 1);
        try {
          const result = await wrapAsync((input: llmApi.Prompt) => {
            'worklet';
            // Two tokens per word is a generous bound; a model whose cache
            // cannot hold the prompt skips the length rather than failing.
            if (runner.getKVCacheState().maxContextLen < words * 2) return null;
            const samplesMs: number[] = [];
            let tokens = 0;
            for (let i = 0; i <= LLM_PREFILL_REPEATS; i++) {
              runner.reset();
              const stats = runner.prefill(input);
              tokens = stats.numTokens;
              if (i > 0) samplesMs.push(stats.durationMs);
            }
            runner.reset();
            return { tokens, samplesMs };
          }, defaultWorkletRuntime)(prompt);
          if (result) sweep[name] = result;
        } finally {
          preprocessor.clear();
        }
      }
      return sweep;
    },
    memoryRunAsync: ({ runner, preprocessor }) => {
      let iteration = 0;
      let lengths: readonly number[] | undefined;
      return async () => {
        // Same bound as the prefill sweep, plus room for the generated tokens.
        lengths ??= await wrapAsync(() => {
          'worklet';
          const { maxContextLen } = runner.getKVCacheState();
          return LLM_MEMORY_WORDS.filter(
            (words) => words === 0 || words * 2 + LLM_MEMORY_NEW_TOKENS <= maxContextLen
          );
        }, defaultWorkletRuntime)();
        const words = lengths[iteration++ % lengths.length]!;
        const content = words === 0 ? LLM_PROMPT : llmLongPrompt(words);
        const prompt = preprocessor.process([{ role: 'user', content }], 1);
        try {
          return await wrapAsync((input: llmApi.Prompt) => {
            'worklet';
            runner.reset();
            const stats = runner.generate(input, {
              maxNewTokens: LLM_MEMORY_NEW_TOKENS,
              temperature: 0,
              ignoreEos: true,
            });
            runner.reset();
            return stats.numTokens;
          }, defaultWorkletRuntime)(prompt);
        } finally {
          preprocessor.clear();
        }
      };
    },
    // A separate, untimed generation with the timed one's settings, so
    // collecting the text costs the timed iterations nothing.
    quality: async ({ runner, preprocessor }) => {
      const prompt = preprocessor.process([{ role: 'user', content: LLM_PROMPT }], 1);
      try {
        const text = await wrapAsync((input: llmApi.Prompt) => {
          'worklet';
          runner.reset();
          let out = '';
          runner.generate(
            input,
            { maxNewTokens: LLM_MAX_NEW_TOKENS, temperature: 0, ignoreEos: true },
            (token: string) => {
              out += token;
            }
          );
          return out;
        }, defaultWorkletRuntime)(prompt);
        return { kind: 'generation', prompt: LLM_PROMPT, text };
      } finally {
        preprocessor.clear();
      }
    },
    note: `independent single-user chat prompt; KV cache reset each iteration; ${LLM_MAX_NEW_TOKENS} generated tokens with EOS ignored; multimodal models are driven text-only`,
  };
}

const llm = llmDriver();

type LLMRewindInstance = LLMBenchmarkInstance & {
  readonly tokenizer: nlpApi.Tokenizer;
  readonly modalities: readonly llmApi.Modality[];
};

const LLM_REWIND_GENERATED_TOKENS = 16;
const LLM_REWIND_MAX_PREFILL_TOKENS = 1_280;
const LLM_REWIND_MIN_PREFILL_BUDGET = 64;
const LLM_REWIND_TARGET_DISTANCE = 1_024;
const LLM_REWIND_PREFILL_MARGIN = 16;
const LLM_REWIND_AUDIO_SAMPLE_RATE = 16_000;

function llmRewindDriver(): Driver<LLMRewindInstance> {
  let lastRun: Record<string, number> | undefined;
  return {
    create: async (config: LLMModel) => {
      const scope = createResourceScope();
      try {
        const instance = scope.track(await llm.create(config));
        const tokenizer = scope.track(
          await wrapAsync(nlpApi.loadTokenizer, defaultWorkletRuntime)(config.tokenizerPath)
        );
        return {
          ...instance,
          tokenizer,
          modalities: config.modalities ?? [],
          dispose: scope.dispose,
        };
      } catch (error) {
        scope.dispose();
        throw error;
      }
    },
    mode: 'async',
    runAsync:
      ({ runner, tokenizer, preprocessor, modalities }) =>
      async () => {
        lastRun = undefined;
        const content: llmApi.ChatMessageContent = [
          ...modalities.map(
            (kind): llmApi.ChatMediaInput =>
              kind === 'image'
                ? { kind, image: IMAGE_512 }
                : { kind, audio: syntheticWaveform(2, LLM_REWIND_AUDIO_SAMPLE_RATE) }
          ),
          'Describe the input in a few words.',
        ];
        const prompt = preprocessor.process([{ role: 'user', content }], 1);
        try {
          lastRun = await wrapAsync((input: llmApi.Prompt) => {
            'worklet';
            const sample = () => {
              const output: string[] = [];
              const stats = runner.generate(
                ' Write one more detail.',
                { maxNewTokens: LLM_REWIND_GENERATED_TOKENS, temperature: 0, ignoreEos: true },
                (token) => output.push(token)
              );
              if (stats.numTokens !== LLM_REWIND_GENERATED_TOKENS || output.length === 0) {
                throw new Error(`Expected ${LLM_REWIND_GENERATED_TOKENS} generated tokens`);
              }
              return JSON.stringify(output);
            };

            runner.reset();
            const empty = runner.getKVCacheState();
            runner.prefill(input);
            const saved = runner.getKVCacheState();
            if (empty.pos !== 0 || saved.pos === 0 || saved.maxContextLen !== empty.maxContextLen) {
              throw new Error('Cache position or capacity changed unexpectedly during prefill');
            }
            const first = sample();

            const remaining = runner.getKVCacheState().remainingTokens;
            const budget = Math.min(LLM_REWIND_MAX_PREFILL_TOKENS, remaining);
            if (budget < LLM_REWIND_MIN_PREFILL_BUDGET) {
              throw new Error('Insufficient context for the rewind check');
            }

            const sentence = ' The model can read this sentence.';
            let lower = 1;
            let upper = budget;
            let stretch = '';
            while (lower <= upper) {
              const repeats = Math.floor((lower + upper) / 2);
              const candidate = sentence.repeat(repeats);
              if (tokenizer.encode(candidate).length <= budget) {
                stretch = candidate;
                lower = repeats + 1;
              } else {
                upper = repeats - 1;
              }
            }
            const added = runner.prefill(stretch).numTokens;
            const advanced = runner.getKVCacheState();
            const targetDistance = Math.min(
              LLM_REWIND_TARGET_DISTANCE,
              budget - LLM_REWIND_PREFILL_MARGIN
            );
            if (advanced.pos - saved.pos <= targetDistance || added > budget) {
              throw new Error('The divergent prefill did not fill the expected cache span');
            }
            runner.reset(saved.pos);
            const rewound = runner.getKVCacheState();
            if (
              rewound.pos !== saved.pos ||
              rewound.remainingTokens !== saved.remainingTokens ||
              rewound.maxContextLen !== saved.maxContextLen
            ) {
              throw new Error('Rewind did not restore the expected cache state');
            }
            if (sample() !== first) throw new Error('Decoded pieces changed after rewind');

            runner.reset();
            const reset = runner.getKVCacheState();
            if (reset.pos !== 0 || reset.remainingTokens !== empty.remainingTokens) {
              throw new Error('Full reset left an occupied cache or changed its capacity');
            }
            runner.prefill(input);
            if (sample() !== first) throw new Error('Decoded pieces changed after a full reset');

            return {
              cacheCapacity: saved.maxContextLen,
              savedPosition: saved.pos,
              advancedPosition: advanced.pos,
              rewoundTokens: advanced.pos - saved.pos,
              generatedTokens: LLM_REWIND_GENERATED_TOKENS,
            };
          }, defaultWorkletRuntime)(prompt);
          return lastRun.rewoundTokens!;
        } finally {
          preprocessor.clear();
        }
      },
    detail: () => lastRun,
    note: 'Deterministic replay after divergent prefill, partial rewind and full reset. Multimodal variants use synthetic images or audio.',
  };
}

const llmRewind = llmRewindDriver();

type TranslationLanguages = Parameters<MarianTranslator['translateWorklet']>[1];
type MarianInstance = MarianTranslator & { readonly languages: TranslationLanguages };

/** Opus-MT: one fixed language pair per model, translated on the worklet. */
const marianTranslation: Driver<MarianInstance> = {
  create: async (config: MarianTranslatorModel) => {
    const translator = await createMarianTranslator(config);
    const { sourceLanguage, targetLanguage } = config;
    return { ...translator, languages: { sourceLanguage, targetLanguage } };
  },
  run: ({ translateWorklet, languages }) => {
    const text = TRANSLATION_TEXT[languages.sourceLanguage]!;
    return () => {
      'worklet';
      return translateWorklet(text, languages).length;
    };
  },
  quality: async ({ translate, languages }) => ({
    kind: 'translation',
    text: await translate(TRANSLATION_TEXT[languages.sourceLanguage]!, languages),
    reference: TRANSLATION_TEXT[languages.targetLanguage],
  }),
};

/** versorMT: one model for every pair, timed on English to German on the worklet. */
const versorTranslation: Driver<VersorTranslator> = {
  create: (config: VersorTranslatorModel) => createVersorTranslator(config),
  run: ({ translateWorklet }) => {
    const text = TRANSLATION_TEXT.en!;
    return () => {
      'worklet';
      return translateWorklet(text, { sourceLanguage: 'en', targetLanguage: 'de' }).length;
    };
  },
  note: 'English to German; the output length decides the decode count.',
};

/** EuroLLM and Hy-MT2: one model for many pairs, timed on English to German. */
const llmTranslation: Driver<LLMTranslator> = {
  create: (config: LLMTranslatorModel) => createLLMTranslator(config),
  mode: 'async',
  runAsync: (instance) => async () =>
    (await instance.translate(TRANSLATION_TEXT.en!, { sourceLanguage: 'en', targetLanguage: 'de' }))
      .length,
  quality: async (instance) => ({
    kind: 'translation',
    text: await instance.translate(TRANSLATION_TEXT.en!, {
      sourceLanguage: 'en',
      targetLanguage: 'de',
    }),
    reference: TRANSLATION_TEXT.de,
  }),
  note: 'English to German; the output length decides the decode count.',
};

/** Drivers that serve a whole task. */
const BY_TASK: Readonly<Record<string, Driver>> = {
  classification,
  styleTransfer,
  semanticSegmentation,
  objectDetection,
  keypointDetection,
  instanceSegmentation,
  imageEmbeddings,
  textEmbeddings,
  decisionMaking,
  gemmaEmbeddings,
  depthEstimation,
  inpainting,
  colbertEmbeddings,
  privacyFilter,
  voiceActivityDetection,
  speechToText,
  ocr,
  textToImage,
  llm,
};

/**
 * Tasks whose models are driven by different factories, keyed by the first
 * segment of the model path: Kokoro and Supertonic (text-to-speech), Whisper,
 * Qwen3-ASR and Cohere Transcribe (speech-to-text), and Opus-MT, versorMT and
 * the LLM translators (translation), share a registry category but not an API.
 */
const BY_TASK_AND_MODEL: Readonly<Record<string, Readonly<Record<string, Driver>>>> = {
  textToSpeech: { SUPERTONIC: supertonicTts, KOKORO: kokoroTts, REVERB: reverbTts },
  speechToText: {
    WHISPER: speechToText,
    QWEN3_ASR: qwen3AsrSpeechToText,
    COHERE_TRANSCRIBE: cohereTranscribeSpeechToText,
  },
  translation: {
    OPUS_MT_EN_DE: marianTranslation,
    OPUS_MT_DE_EN: marianTranslation,
    OPUS_MT_EN_ES: marianTranslation,
    OPUS_MT_ES_EN: marianTranslation,
    OPUS_MT_EN_FR: marianTranslation,
    OPUS_MT_FR_EN: marianTranslation,
    VERSORMT_EU10: versorTranslation,
    EUROLLM_1_7B: llmTranslation,
    HY_MT2_1_8B: llmTranslation,
  },
};

/**
 * Resolves the driver for a variant.
 * @param variant The registry variant to benchmark.
 * @param suite The workload to run.
 * @returns Its driver, or null when the task has none — `tokenizer` is a
 * registry entry but not a model, and a task added to the registry without a
 * driver here is reported as skipped rather than silently dropped.
 */
export function driverFor(variant: RegistryVariant, suite?: SuiteName): Driver | null {
  if (suite === 'llm-rewind' && variant.task === 'llm') return llmRewind;
  const byModel = BY_TASK_AND_MODEL[variant.task];
  if (byModel) {
    const family = variant.model.split('.')[0]!;
    return byModel[family] ?? null;
  }
  return BY_TASK[variant.task] ?? null;
}
