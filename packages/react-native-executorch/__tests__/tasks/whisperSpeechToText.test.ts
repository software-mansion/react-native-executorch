/**
 * Whisper live streaming: what each `stream` call owns, and which options
 * reach the transcriptions it starts.
 *
 * The decode loop depends on real weights and is not what these tests are
 * about (see `remainingTasks.test.ts`): the fake decoder writes "hello world"
 * for any audio, which is enough to tell whose audio a stream was given.
 */
import { RangeDim, f32, i64, method } from '../../src/core/schema';
import { createWhisperSpeechToText } from '../../src/extensions/speech/tasks/whisperSpeechToText';
import { fakeJsi } from '../support/fakeJsi';
import type { FakeTensor } from '../support/fakeTensor';
import { exported } from '../support/fixtures';

const MODEL_PATH = '/models/whisper.pte';
const TOKENIZER_PATH = '/models/tokenizer.json';
const VAD_PATH = '/models/vad.pte';

const VAD_FRAMES = RangeDim(1, 500);
const VAD_SCHEMA = exported(method('forward', [f32(VAD_FRAMES, 400)], [f32(1, VAD_FRAMES, 2)]));

const config = {
  modelPath: MODEL_PATH,
  tokenizerPath: TOKENIZER_PATH,
  supportedLanguages: ['en'],
  vadModel: {
    modelPath: VAD_PATH,
    defaultOptions: {
      speechThreshold: 0.5,
      minSpeechDurationMs: 250,
      minSilenceDurationMs: 100,
      speechPadMs: 30,
      mergeGapMs: 100,
    },
  },
} as const;

const TOKENS = ['<|endoftext|>', '<|startoftranscript|>', '<|notimestamps|>', 'hello', 'world'];
/** The token the decoder writes after each one it is fed; any other ends the text. */
const NEXT: Record<string, string> = { '<|notimestamps|>': 'hello', 'hello': 'world' };

type Results = AsyncGenerator<{ committed: string; nonCommitted: string }>;

/** Runs once, inside the next transcription: what happens while it is running. */
let duringTranscription: (() => void) | undefined;

/**
 * Registers a model that writes "hello world" for any audio, and returns the
 * length in seconds of each audio it was given.
 */
const registerHelloWorld = () => {
  const heard: number[] = [];
  fakeJsi.registerModel(MODEL_PATH, {
    schema: exported({
      ...method('encode', [f32(RangeDim(1, 480000))], [f32(1, 2, 2)]),
      ...method('decode', [i64(1, 1), i64(1), f32(1, 2, 2)], [f32(1, 1, TOKENS.length)]),
    }),
    execute: (name, inputs, outputs) => {
      if (name === 'encode') {
        heard.push((inputs[0] as FakeTensor).shape[0]! / 16000);
        const run = duringTranscription;
        duringTranscription = undefined;
        run?.();
      } else {
        const fed = TOKENS[Number((inputs[0] as FakeTensor).getElement(0))]!;
        const logits = outputs[0]!;
        for (let i = 0; i < TOKENS.length; i++) logits.setElement(i, 0);
        logits.setElement(TOKENS.indexOf(NEXT[fed] ?? '<|endoftext|>'), 1);
      }
    },
  });
  fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: TOKENS, specialIds: [0, 1, 2] });
  return heard;
};

/** Registers a VAD that gives every frame that is not all zeros `speech` as its probability. */
const registerVad = (speech = 1) =>
  fakeJsi.registerModel(VAD_PATH, {
    schema: VAD_SCHEMA,
    execute: (_, inputs, outputs) => {
      const frames = inputs[0] as FakeTensor;
      const [rows, width] = frames.shape as [number, number];
      for (let r = 0; r < rows; r++) {
        let silent = true;
        for (let c = 0; c < width && silent; c++) silent = frames.getElement(r * width + c) === 0;
        outputs[0]!.setElement(r * 2, silent ? 1 : 1 - speech);
      }
    },
  });

const seconds = (s: number) => new Float32Array(s * 16000);
const speech = (s: number) => seconds(s).map((_, i) => (i % 2 ? 0.5 : -0.5));

/** The results a stopped stream still has to give. */
const rest = async (results: Results) => {
  const left = [];
  for await (const result of results) left.push(result);
  return left;
};

/** Resolves to 'nothing' for a stream that does not answer within a second. */
const answer = async <T>(next: Promise<T>) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const nothing = new Promise<'nothing'>((resolve) => {
    timer = setTimeout(resolve, 1000, 'nothing');
  });
  try {
    return await Promise.race([next, nothing]);
  } finally {
    clearTimeout(timer);
  }
};

describe('createWhisperSpeechToText stream', () => {
  it("checks a transcription for speech with the stream's vadOptions", async () => {
    registerHelloWorld();
    registerVad(0.4);
    const stt = await createWhisperSpeechToText(config);

    const results = stt.stream({ language: 'en', vadOptions: { speechThreshold: 0.3 } });
    const first = results.next();
    stt.streamInsert(speech(1));

    expect((await first).value).toEqual({ committed: '', nonCommitted: 'hello world' });
    stt.streamStop();
    expect(await rest(results)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });

  it('starts a new stream right after streamStop()', async () => {
    const heard = registerHelloWorld();
    registerVad();
    const stt = await createWhisperSpeechToText(config);

    const stopped = stt.stream({ language: 'en' });
    const stoppedNext = stopped.next(); // a consumer waiting for audio
    stt.streamStop();
    const restarted = stt.stream({ language: 'en' });
    const first = restarted.next();
    await new Promise((resolve) => setTimeout(resolve, 0));
    stt.streamInsert(speech(2));

    expect(await answer(first)).toEqual({
      done: false,
      value: { committed: '', nonCommitted: 'hello world' },
    });
    // The audio was not the stopped stream's: it ended without a result.
    expect(await answer(stoppedNext)).toEqual({ done: true, value: undefined });
    expect(heard).toEqual([2]);

    stt.streamStop();
    expect(await rest(restarted)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });

  it('keeps a stream stopped during a transcription apart from the one started next', async () => {
    const heard = registerHelloWorld();
    registerVad();
    const stt = await createWhisperSpeechToText(config);

    const stopped = stt.stream({ language: 'en' });
    const stoppedFirst = stopped.next();
    let restarted!: Results;
    let first!: ReturnType<Results['next']>;
    duringTranscription = () => {
      stt.streamStop();
      restarted = stt.stream({ language: 'en' });
      first = restarted.next();
    };
    stt.streamInsert(speech(1));
    expect((await stoppedFirst).value).toEqual({ committed: '', nonCommitted: 'hello world' });

    stt.streamInsert(speech(2)); // the new stream's audio
    expect(await answer(first)).toEqual({
      done: false,
      value: { committed: '', nonCommitted: 'hello world' },
    });
    // The stopped stream commits its own second, and nothing of the new audio.
    expect(await answer(rest(stopped))).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    expect(heard).toEqual([1, 2, 1]);

    // It ended while the new stream was hearing speech: the pause that follows
    // still ends the new stream's phrase.
    const afterPause = restarted.next();
    stt.streamInsert(seconds(1));
    expect(await answer(afterPause)).toEqual({
      done: false,
      value: { committed: 'hello world', nonCommitted: '' },
    });

    stt.streamStop();
    expect(await rest(restarted)).toEqual([]);
    stt.dispose();
  });
});
