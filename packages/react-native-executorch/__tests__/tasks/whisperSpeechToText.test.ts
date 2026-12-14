/**
 * Whisper's speech check and live streaming: which `vadOptions` reach a
 * transcription, when a stream may start, and what a stopped one still does.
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

/** True while another thread runs the VAD model: like the native one, it then throws. */
let vadBusy = false;
/**
 * Runs once inside the first transcription's speech check, which is the VAD
 * run that follows the live detection's.
 */
let duringSpeechCheck: (() => void) | undefined;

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
const registerVad = (speech = 1) => {
  let runs = 0;
  vadBusy = false;
  duringSpeechCheck = undefined;
  fakeJsi.registerModel(VAD_PATH, {
    schema: VAD_SCHEMA,
    execute: (_, inputs, outputs) => {
      if (vadBusy) throw new Error('execute: Model is currently in use');
      if (++runs === 2) duringSpeechCheck?.();
      const frames = inputs[0] as FakeTensor;
      const [rows, width] = frames.shape as [number, number];
      for (let r = 0; r < rows; r++) {
        let silent = true;
        for (let c = 0; c < width && silent; c++) silent = frames.getElement(r * width + c) === 0;
        outputs[0]!.setElement(r * 2, silent ? 1 : 1 - speech);
      }
    },
  });
};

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

describe('createWhisperSpeechToText vadOptions and stream', () => {
  it('checks audio for speech with the vadOptions given to transcribe', async () => {
    registerHelloWorld();
    registerVad(0.4);
    const stt = await createWhisperSpeechToText(config);

    expect(await stt.transcribe(speech(1), { language: 'en' })).toBe('');
    expect(
      await stt.transcribe(speech(1), { language: 'en', vadOptions: { speechThreshold: 0.3 } })
    ).toBe('hello world');
    stt.dispose();
  });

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

  it('rejects a stream started before the stopped one has finished', async () => {
    const heard = registerHelloWorld();
    registerVad();
    const stt = await createWhisperSpeechToText(config);

    const stopped = stt.stream({ language: 'en' });
    const stoppedNext = stopped.next(); // a consumer waiting for audio
    stt.streamStop();
    await expect(stt.stream({ language: 'en' }).next()).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    // The rejected call left the stopped stream alone: it ends without a result.
    expect(await answer(stoppedNext)).toEqual({ done: true, value: undefined });

    const restarted = stt.stream({ language: 'en' });
    const first = restarted.next();
    stt.streamInsert(speech(2));
    expect(await answer(first)).toEqual({
      done: false,
      value: { committed: '', nonCommitted: 'hello world' },
    });
    expect(heard).toEqual([2]);

    stt.streamStop();
    expect(await rest(restarted)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });

  it('starts no stream while a stopped one is still transcribing', async () => {
    const heard = registerHelloWorld();
    registerVad();
    const stt = await createWhisperSpeechToText(config);

    const stopped = stt.stream({ language: 'en' });
    const stoppedFirst = stopped.next();
    let early!: Promise<unknown>;
    // The worklet thread is checking the stopped stream's audio for speech, so
    // the VAD model is in use: a stream started now would run it a second time.
    duringSpeechCheck = () => {
      vadBusy = true;
      stt.streamStop();
      early = stt
        .stream({ language: 'en' })
        .next()
        .catch((error: unknown) => error);
      stt.streamInsert(speech(2));
    };
    stt.streamInsert(speech(1));

    expect((await stoppedFirst).value).toEqual({ committed: '', nonCommitted: 'hello world' });
    expect(await answer(early)).toMatchObject({ code: 'INVALID_STATE' });
    vadBusy = false;

    // The stopped stream commits its own second: audio sent after the stop is
    // not its own.
    expect(await rest(stopped)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    expect(heard).toEqual([1, 1]);

    // Once it has finished, a new stream starts and hears its own audio only.
    const restarted = stt.stream({ language: 'en' });
    const first = restarted.next();
    stt.streamInsert(speech(2));
    expect((await first).value).toEqual({ committed: '', nonCommitted: 'hello world' });
    expect(heard).toEqual([1, 1, 2]);

    stt.streamStop();
    expect(await rest(restarted)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });
});
