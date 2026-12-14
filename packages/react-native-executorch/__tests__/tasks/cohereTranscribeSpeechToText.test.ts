/**
 * Cohere Transcribe pipeline contract: the encode/decode schema, how audio is
 * cut to whole encoder blocks, the prompt the decoder is fed, the retry when
 * the model answers "no speech" on audio the VAD heard speech in, and how long
 * audio is split.
 *
 * The fake decoder picks its next token from the token it was fed, so these
 * tests pin the TypeScript around the model rather than the model itself.
 */
import { RangeDim, f32, i64, method } from '../../src/core/schema';
import { createCohereTranscribeSpeechToText } from '../../src/extensions/speech/tasks/cohereTranscribeSpeechToText';
import { fakeJsi } from '../support/fakeJsi';
import type { FakeTensor } from '../support/fakeTensor';
import { exported } from '../support/fixtures';

const MODEL_PATH = '/models/cohere.pte';
const TOKENIZER_PATH = '/models/tokenizer.json';
const VAD_PATH = '/models/vad.pte';

const VAD_FRAMES = RangeDim(1, 500);
const VAD_SCHEMA = exported(method('forward', [f32(VAD_FRAMES, 400)], [f32(1, VAD_FRAMES, 2)]));
const config = {
  name: 'cohere-transcribe',
  modelPath: MODEL_PATH,
  tokenizerPath: TOKENIZER_PATH,
  vadModel: {
    modelPath: VAD_PATH,
    defaultOptions: {
      speechThreshold: 0.6,
      minSpeechDurationMs: 250,
      minSilenceDurationMs: 100,
      speechPadMs: 30,
      mergeGapMs: 0,
    },
  },
} as const;

// Two characters in neither vocabulary: each is written as the three pieces
// of its UTF-8 bytes, which only decode together.
const RARE_A = ['<0xE6>', '<0x8D>', '<0xA8>']; // 捨
const RARE_B = ['<0xE9>', '<0x8F>', '<0xA1>']; // 鏡

// prettier-ignore
const TOKENS = [
  '<|endoftext|>', '▁', '<|startofcontext|>', '<|startoftranscript|>', '<|pnc|>',
  '<|verbatim|>', '<|clean|>', '<|unklang|>',
  '<|ar|>', '<|de|>', '<|el|>', '<|en|>', '<|es|>', '<|fr|>', '<|it|>', '<|ja|>', '<|ko|>',
  '<|nl|>', '<|pl|>', '<|pt|>', '<|vi|>', '<|zh|>',
  'hello', 'world', ...RARE_A, ...RARE_B,
];
const ID = Object.fromEntries(TOKENS.map((t, i) => [t, i]));
const EOS = ID['<|endoftext|>']!;
const VOCAB = TOKENS.length;
const BLOCK = 1280; // samples per encoder frame
const MIN_BLOCKS = 8; // 0.64 s, above the VAD's shortest speech, to reach the padding
const MAX_BLOCKS = 25; // 2 s windows keep the split test small
const MAX_TOKENS = 16;

const FRAMES = RangeDim(MIN_BLOCKS, MAX_BLOCKS);
/** The model's schema, for a window of `maxBlocks` encoder frames. */
const schema = (maxBlocks: number) => {
  const frames = RangeDim(MIN_BLOCKS, maxBlocks);
  return exported({
    ...method(
      'encode',
      [f32(RangeDim(MIN_BLOCKS * BLOCK, maxBlocks * BLOCK, BLOCK))],
      [f32(2, 1, frames, 2)]
    ),
    ...method('decode', [i64(1, 1), i64(1), f32(2, 1, frames, 2)], [f32(1, VOCAB)]),
    ...method('get_max_tokens', [], [{ kind: 'Int' }]),
    ...method('get_eos_id', [], [{ kind: 'Int' }]),
  });
};
const SCHEMA = schema(MAX_BLOCKS);

type Calls = {
  encode: { samples: number; frames: number }[];
  decode: { token: string; position: number }[];
};

const ALIGN_TOKENIZER_PATH = '/models/alignment_tokenizer.json';
// The word timestamp head's vocabulary; the word-start marker is its blank,
// the last class.
const ALIGN_TOKENS = ['hello', 'world', ...RARE_A, ...RARE_B, '▁'];
const ALIGN_BLANK = ALIGN_TOKENS.length - 1;
const TIMED_SCHEMA = exported({
  ...SCHEMA,
  ...method(
    'align',
    [f32(RangeDim(MIN_BLOCKS * BLOCK, MAX_BLOCKS * BLOCK, BLOCK))],
    [f32(FRAMES, ALIGN_TOKENS.length), f32(RangeDim(8 * MIN_BLOCKS, 8 * MAX_BLOCKS, 8), 2)]
  ),
});

/** True while another thread runs the VAD model: like the native one, it then throws. */
let vadBusy = false;
/**
 * Runs once inside the first transcription's speech check, which is the VAD
 * run that follows the live detection's.
 */
let duringSpeechCheck: (() => void) | undefined;

/**
 * Registers the model. `next` maps a fed token to the logits that follow it,
 * as `{ token: score }`; a token without an entry is followed by EOS. With
 * `ctc`, the model also exports `align`, whose CTC head reads `ctc[frame]` as
 * the word heard in that 80 ms frame (blank otherwise), with flat boundary
 * scores. Without it, `untimed` is the schema of the model.
 */
const register = (
  next: Record<string, Record<string, number>>,
  ctc?: (frame: number) => string,
  untimed = SCHEMA
) => {
  const calls: Calls = { encode: [], decode: [] };
  fakeJsi.registerModel(MODEL_PATH, {
    schema: ctc ? TIMED_SCHEMA : untimed,
    execute: (name, inputs, outputs) => {
      if (name === 'align') {
        const [lp, boundary] = outputs as [FakeTensor, FakeTensor];
        for (let f = 0; f < lp.shape[0]!; f++) {
          const heard = ALIGN_TOKENS.indexOf(ctc!(f));
          for (let c = 0; c < ALIGN_TOKENS.length; c++) {
            lp.setElement(
              f * ALIGN_TOKENS.length + c,
              c === (heard < 0 ? ALIGN_BLANK : heard) ? 0 : -10
            );
          }
        }
        for (let i = 0; i < boundary.shape[0]! * 2; i++) boundary.setElement(i, -1);
        return undefined;
      }
      if (name === 'get_max_tokens') return [MAX_TOKENS];
      if (name === 'get_eos_id') return [EOS];
      if (name === 'encode') {
        calls.encode.push({
          samples: (inputs[0] as FakeTensor).shape[0]!,
          frames: outputs[0]!.shape[2]!,
        });
      } else if (name === 'decode') {
        const token = TOKENS[Number((inputs[0] as FakeTensor).getElement(0))]!;
        calls.decode.push({ token, position: Number((inputs[1] as FakeTensor).getElement(0)) });
        const logits = outputs[0]!;
        for (let i = 0; i < VOCAB; i++) logits.setElement(i, 0);
        for (const [t, score] of Object.entries(next[token] ?? { '<|endoftext|>': 1 })) {
          logits.setElement(ID[t]!, score);
        }
      }
      return undefined;
    },
  });
  fakeJsi.registerModel(VAD_PATH, { schema: VAD_SCHEMA });
  fakeJsi.registerTokenizer(TOKENIZER_PATH, {
    tokens: TOKENS,
    specialIds: [0, 2, 3, 4, 5, 6, 7],
    byteFallback: true,
  });
  fakeJsi.registerTokenizer(ALIGN_TOKENIZER_PATH, { tokens: ALIGN_TOKENS, byteFallback: true });
  return calls;
};

const timedConfig = { ...config, alignmentTokenizerPath: ALIGN_TOKENIZER_PATH };

/** The decoder writes "hello world" after the prompt's language token. */
const HELLO_WORLD = {
  '<|unklang|>': { hello: 1 },
  '<|en|>': { hello: 1 },
  'hello': { world: 1 },
};

const seconds = (s: number) => new Float32Array(Math.round(s * 16000));
const speech = (s: number) => seconds(s).map((_, i) => (i % 2 ? 0.5 : -0.5));

/** Registers a VAD that hears speech, with this probability, in every frame that is not all zeros. */
const registerVad = (probability = 1) => {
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
        outputs[0]!.setElement(r * 2, silent ? 1 : 1 - probability);
      }
    },
  });
};

describe('createCohereTranscribeSpeechToText', () => {
  it('feeds the prompt one position at a time, then decodes until EOS', async () => {
    const calls = register(HELLO_WORLD);
    const stt = await createCohereTranscribeSpeechToText(config);

    const streamed: string[] = [];
    const text = await stt.transcribe(speech(1), undefined, (t) => streamed.push(t));

    expect(text).toBe('hello world');
    expect(calls.decode).toEqual(
      [
        '▁',
        '<|startofcontext|>',
        '<|startoftranscript|>',
        '<|pnc|>',
        '<|verbatim|>',
        '<|unklang|>',
        'hello',
        'world',
      ].map((token, position) => ({ token, position }))
    );
    // Tokens reach the RN thread through scheduleOnRN, a macrotask.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(streamed).toEqual(['hello', ' world']);
    stt.dispose();
  });

  it('streams word breaks a SentencePiece decoder strips from a lone token', async () => {
    register(HELLO_WORLD);
    // Each word carries its space, and the decoder strips the first one, as
    // Cohere's `Strip(start=1)` does.
    const tokens = TOKENS.map((t) => (t === 'hello' || t === 'world' ? ` ${t}` : t));
    fakeJsi.registerTokenizer(TOKENIZER_PATH, {
      tokens,
      specialIds: [0, 2, 3, 4, 5, 6, 7],
      concat: true,
      stripStart: true,
    });
    const stt = await createCohereTranscribeSpeechToText(config);

    const streamed: string[] = [];
    const text = await stt.transcribe(speech(1), undefined, (t) => streamed.push(t));

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(text).toBe('hello world');
    expect(streamed.join('')).toBe(text);
    stt.dispose();
  });

  it('sets the language and the transcript mode through the prompt', async () => {
    const calls = register(HELLO_WORLD);
    const stt = await createCohereTranscribeSpeechToText(config);

    await stt.transcribe(speech(1), { language: 'en', transcriptMode: 'clean' });

    expect(calls.decode.slice(4, 6).map((c) => c.token)).toEqual(['<|clean|>', '<|en|>']);
    stt.dispose();
  });

  it('decodes again without the "no speech" answer when the VAD heard speech', async () => {
    // The start token alone narrowly beats the first word.
    const calls = register({ ...HELLO_WORLD, '<|unklang|>': { '▁': 2, 'hello': 1 } });
    const stt = await createCohereTranscribeSpeechToText(config);

    const streamed: string[] = [];
    expect(await stt.transcribe(speech(1), undefined, (t) => streamed.push(t))).toBe('hello world');
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The discarded "no speech" pass streams nothing.
    expect(streamed).toEqual(['hello', ' world']);
    // One encode; the second pass replays the prompt against the same audio.
    expect(calls.encode).toHaveLength(1);
    expect(calls.decode.map((c) => c.token)).toEqual([
      ...[
        '▁',
        '<|startofcontext|>',
        '<|startoftranscript|>',
        '<|pnc|>',
        '<|verbatim|>',
        '<|unklang|>',
        '▁',
      ],
      ...[
        '▁',
        '<|startofcontext|>',
        '<|startoftranscript|>',
        '<|pnc|>',
        '<|verbatim|>',
        '<|unklang|>',
        'hello',
        'world',
      ],
    ]);
    stt.dispose();
  });

  it('skips audio the VAD finds no speech in', async () => {
    const calls = register(HELLO_WORLD);
    registerVad();
    const stt = await createCohereTranscribeSpeechToText(config);

    expect(await stt.transcribe(seconds(1))).toBe('');
    expect(calls.encode).toEqual([]);
    expect(calls.decode).toEqual([]);
    stt.dispose();
  });

  it('encodes whole blocks only, padding audio shorter than the smallest input', async () => {
    const calls = register(HELLO_WORLD);
    const stt = await createCohereTranscribeSpeechToText(config);

    await stt.transcribe(speech(1.5)); // 24000 samples = 18.75 blocks
    await stt.transcribe(speech(0.4)); // 6400 samples, under the 8-block minimum

    expect(calls.encode).toEqual([
      { samples: 18 * BLOCK, frames: 18 },
      { samples: MIN_BLOCKS * BLOCK, frames: MIN_BLOCKS },
    ]);
    stt.dispose();
  });

  it('stops at the token limit', async () => {
    register({ '<|unklang|>': { hello: 1 }, 'hello': { hello: 1 } });
    const stt = await createCohereTranscribeSpeechToText(config);

    const text = await stt.transcribe(speech(1));

    // 6 prompt positions leave 10 for the transcript.
    expect(text.split(' ')).toHaveLength(MAX_TOKENS - 6);
    stt.dispose();
  });

  it('splits audio longer than the window at the pause the VAD finds', async () => {
    const calls = register(HELLO_WORLD);
    registerVad();
    const stt = await createCohereTranscribeSpeechToText(config);

    // 1.5 s of speech, a 0.5 s pause, then 1.5 s more: 3.5 s exceeds the 2 s window.
    const audio = speech(3.5);
    audio.fill(0, 1.5 * 16000, 2 * 16000);
    const streamed: string[] = [];
    const text = await stt.transcribe(audio, undefined, (t) => streamed.push(t));

    expect(text).toBe('hello world hello world');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(streamed.join('')).toBe(text);
    expect(calls.encode).toHaveLength(2);
    for (const { samples } of calls.encode) expect(samples).toBeLessThanOrEqual(MAX_BLOCKS * BLOCK);
    stt.dispose();
  });

  it('rejects a language the model does not support', async () => {
    register(HELLO_WORLD);
    const stt = await createCohereTranscribeSpeechToText(config);

    await expect(stt.transcribe(speech(1), { language: 'xx' as never })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    stt.dispose();
  });

  it('rejects options named like Object.prototype keys', async () => {
    register(HELLO_WORLD);
    const stt = await createCohereTranscribeSpeechToText(config);

    for (const options of [{ language: 'constructor' }, { transcriptMode: 'toString' }]) {
      await expect(stt.transcribe(speech(1), options as never)).rejects.toMatchObject({
        code: 'INVALID_ARGUMENT',
      });
    }
    stt.dispose();
  });

  it('rejects a tokenizer without the Cohere special tokens', async () => {
    register(HELLO_WORLD);
    fakeJsi.registerTokenizer(TOKENIZER_PATH, {
      tokens: TOKENS.filter((t) => t !== '<|unklang|>'),
    });

    await expect(createCohereTranscribeSpeechToText(config)).rejects.toMatchObject({
      code: 'LOAD_FAILED',
    });
  });

  it('rejects a model without the encode/decode methods', async () => {
    fakeJsi.registerModel(MODEL_PATH, {
      schema: exported(method('forward', [f32(1)], [f32(1)])),
    });
    fakeJsi.registerModel(VAD_PATH, { schema: VAD_SCHEMA });
    fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: TOKENS });

    await expect(createCohereTranscribeSpeechToText(config)).rejects.toMatchObject({
      code: 'SCHEMA_MISMATCH',
    });
  });
  it('times each word from the CTC alignment, refined by the boundary head', async () => {
    // "hello" in frames 0-1, "world" in frames 3-4 (80 ms each).
    register(HELLO_WORLD, (f) => (f <= 1 ? 'hello' : f === 3 || f === 4 ? 'world' : '▁'));
    const stt = await createCohereTranscribeSpeechToText(timedConfig);

    const result = await stt.transcribeWithTimestamps(speech(1));

    // Flat boundary scores keep each boundary where the alignment puts it.
    expect(result).toEqual({
      text: 'hello world',
      words: [
        { text: 'hello', start: 0, end: 0.16 },
        { text: 'world', start: 0.24, end: 0.4 },
      ],
    });
    stt.dispose();
  });

  it('offsets the words of each piece of long audio by where the piece starts', async () => {
    register(HELLO_WORLD, (f) => (f <= 1 ? 'hello' : f === 3 || f === 4 ? 'world' : '▁'));
    registerVad();
    const stt = await createCohereTranscribeSpeechToText(timedConfig);

    // 1.5 s of speech, a 0.5 s pause, then 1.5 s more: two pieces.
    const audio = speech(3.5);
    audio.fill(0, 1.5 * 16000, 2 * 16000);
    const { words } = await stt.transcribeWithTimestamps(audio);

    expect(words.map((w) => w.text)).toEqual(['hello', 'world', 'hello', 'world']);
    expect(words[0]).toEqual({ text: 'hello', start: 0, end: 0.16 });
    // The second piece starts with the speech after the pause, near 2 s.
    expect(words[2]!.start).toBeGreaterThan(1.9);
    expect(words[2]!.end - words[2]!.start).toBeCloseTo(0.16);
    stt.dispose();
  });

  it.each([
    {
      where: 'inside the text',
      // What the head hears in each 80 ms frame: one label per byte piece.
      frames: ['hello', 'hello', '▁', ...RARE_A, ...RARE_B, '▁', 'world', 'world'],
      text: 'hello 捨鏡 world',
      words: [
        { text: 'hello', start: 0, end: 0.16 },
        { text: '捨', start: 0.24, end: 0.48 },
        { text: '鏡', start: 0.48, end: 0.72 },
        { text: 'world', start: 0.8, end: 0.96 },
      ],
    },
    {
      where: 'at its end',
      frames: ['hello', 'hello', '▁', ...RARE_A],
      text: 'hello 捨',
      words: [
        { text: 'hello', start: 0, end: 0.16 },
        { text: '捨', start: 0.24, end: 0.48 },
      ],
    },
  ])(
    'times the characters of a run of byte-fallback pieces $where',
    async ({ frames, text, words }) => {
      // The decoder writes each label once, after the Japanese prompt.
      const said = frames.filter((label, f) => label !== '▁' && label !== frames[f - 1]);
      register(
        Object.fromEntries(said.map((token, i) => [said[i - 1] ?? '<|ja|>', { [token]: 1 }])),
        (f) => frames[f] ?? '▁'
      );
      const stt = await createCohereTranscribeSpeechToText(timedConfig);

      const result = await stt.transcribeWithTimestamps(speech(1), { language: 'ja' });

      expect(result).toEqual({ text, words });
      stt.dispose();
    }
  );

  it("rejects an alignment tokenizer that is not the word timestamp head's", async () => {
    register(HELLO_WORLD, () => '▁');

    // The transcript's own tokenizer has the word-start marker too, but not as
    // the head's blank.
    await expect(
      createCohereTranscribeSpeechToText({ ...config, alignmentTokenizerPath: TOKENIZER_PATH })
    ).rejects.toMatchObject({ code: 'LOAD_FAILED' });
  });

  it('keeps transcribing with a model or config that cannot time words', async () => {
    register(HELLO_WORLD);
    const plain = await createCohereTranscribeSpeechToText(timedConfig);
    expect(await plain.transcribe(speech(1))).toBe('hello world');
    await expect(plain.transcribeWithTimestamps(speech(1))).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    plain.dispose();

    register(HELLO_WORLD, () => '▁');
    const untimed = await createCohereTranscribeSpeechToText(config);
    await expect(untimed.transcribeWithTimestamps(speech(1))).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    untimed.dispose();
  });
});

describe('createCohereTranscribeSpeechToText vadOptions and stream', () => {
  type Results = AsyncGenerator<{ committed: string; nonCommitted: string }>;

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

  /** The length in seconds of each audio the model was given. */
  const heard = (calls: Calls) => calls.encode.map((call) => Math.round(call.samples / 16000));

  /**
   * Registers a model that writes "hello world" for any audio. Its window is
   * 4 s: a stream commits by itself once its audio fills the window, which
   * these tests stay under.
   */
  const registerHelloWorld = () => register(HELLO_WORLD, undefined, schema(50));

  it('checks audio for speech with the vadOptions given to transcribe', async () => {
    registerHelloWorld();
    registerVad(0.4);
    const stt = await createCohereTranscribeSpeechToText(config);

    expect(await stt.transcribe(speech(1))).toBe('');
    expect(await stt.transcribe(speech(1), { vadOptions: { speechThreshold: 0.3 } })).toBe(
      'hello world'
    );
    stt.dispose();
  });

  it("checks a transcription for speech with the stream's vadOptions", async () => {
    registerHelloWorld();
    registerVad(0.4);
    const stt = await createCohereTranscribeSpeechToText(config);

    const results = stt.stream({ vadOptions: { speechThreshold: 0.3 } });
    const first = results.next();
    stt.streamInsert(speech(1));

    expect((await first).value).toEqual({ committed: '', nonCommitted: 'hello world' });
    stt.streamStop();
    expect(await rest(results)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });

  it('rejects a stream started before the stopped one has finished', async () => {
    const calls = registerHelloWorld();
    registerVad();
    const stt = await createCohereTranscribeSpeechToText(config);

    const stopped = stt.stream();
    const stoppedNext = stopped.next(); // a consumer waiting for audio
    stt.streamStop();
    await expect(stt.stream().next()).rejects.toMatchObject({ code: 'INVALID_STATE' });
    // The rejected call left the stopped stream alone: it ends without a result.
    expect(await answer(stoppedNext)).toEqual({ done: true, value: undefined });

    const restarted = stt.stream();
    const first = restarted.next();
    stt.streamInsert(speech(2));
    expect(await answer(first)).toEqual({
      done: false,
      value: { committed: '', nonCommitted: 'hello world' },
    });
    expect(heard(calls)).toEqual([2]);

    stt.streamStop();
    expect(await rest(restarted)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });

  it('starts no stream while a stopped one is still transcribing', async () => {
    const calls = registerHelloWorld();
    registerVad();
    const stt = await createCohereTranscribeSpeechToText(config);

    const stopped = stt.stream();
    const stoppedFirst = stopped.next();
    let early!: Promise<unknown>;
    // The worklet thread is checking the stopped stream's audio for speech, so
    // the VAD model is in use: a stream started now would run it a second time.
    duringSpeechCheck = () => {
      vadBusy = true;
      stt.streamStop();
      early = stt
        .stream()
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
    expect(heard(calls)).toEqual([1, 1]);

    // Once it has finished, a new stream starts and hears its own audio only.
    const restarted = stt.stream();
    const first = restarted.next();
    stt.streamInsert(speech(2));
    expect((await first).value).toEqual({ committed: '', nonCommitted: 'hello world' });
    expect(heard(calls)).toEqual([1, 1, 2]);

    stt.streamStop();
    expect(await rest(restarted)).toEqual([{ committed: 'hello world', nonCommitted: '' }]);
    stt.dispose();
  });
});
