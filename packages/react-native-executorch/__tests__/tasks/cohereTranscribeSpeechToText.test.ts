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

// prettier-ignore
const TOKENS = [
  '<|endoftext|>', '▁', '<|startofcontext|>', '<|startoftranscript|>', '<|pnc|>',
  '<|verbatim|>', '<|clean|>', '<|unklang|>',
  '<|ar|>', '<|de|>', '<|el|>', '<|en|>', '<|es|>', '<|fr|>', '<|it|>', '<|ja|>', '<|ko|>',
  '<|nl|>', '<|pl|>', '<|pt|>', '<|vi|>', '<|zh|>',
  'hello', 'world',
];
const ID = Object.fromEntries(TOKENS.map((t, i) => [t, i]));
const EOS = ID['<|endoftext|>']!;
const VOCAB = TOKENS.length;
const BLOCK = 1280; // samples per encoder frame
const MIN_BLOCKS = 8; // 0.64 s, above the VAD's shortest speech, to reach the padding
const MAX_BLOCKS = 25; // 2 s windows keep the split test small
const MAX_TOKENS = 16;

const FRAMES = RangeDim(MIN_BLOCKS, MAX_BLOCKS);
const SCHEMA = exported({
  ...method(
    'encode',
    [f32(RangeDim(MIN_BLOCKS * BLOCK, MAX_BLOCKS * BLOCK, BLOCK))],
    [f32(2, 1, FRAMES, 2)]
  ),
  ...method('decode', [i64(1, 1), i64(1), f32(2, 1, FRAMES, 2)], [f32(1, VOCAB)]),
  ...method('get_max_tokens', [], [{ kind: 'Int' }]),
  ...method('get_eos_id', [], [{ kind: 'Int' }]),
});

type Calls = {
  encode: { samples: number; frames: number }[];
  decode: { token: string; position: number }[];
};

/**
 * Registers the model. `next` maps a fed token to the logits that follow it,
 * as `{ token: score }`; a token without an entry is followed by EOS.
 */
const register = (next: Record<string, Record<string, number>>) => {
  const calls: Calls = { encode: [], decode: [] };
  fakeJsi.registerModel(MODEL_PATH, {
    schema: SCHEMA,
    execute: (name, inputs, outputs) => {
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
  fakeJsi.registerTokenizer(TOKENIZER_PATH, { tokens: TOKENS, specialIds: [0, 2, 3, 4, 5, 6, 7] });
  return calls;
};

/** The decoder writes "hello world" after the prompt's language token. */
const HELLO_WORLD = {
  '<|unklang|>': { hello: 1 },
  '<|en|>': { hello: 1 },
  'hello': { world: 1 },
};

const seconds = (s: number) => new Float32Array(Math.round(s * 16000));
const speech = (s: number) => seconds(s).map((_, i) => (i % 2 ? 0.5 : -0.5));

/** Registers a VAD that hears speech in every frame that is not all zeros. */
const registerVad = () =>
  fakeJsi.registerModel(VAD_PATH, {
    schema: VAD_SCHEMA,
    execute: (_, inputs, outputs) => {
      const frames = inputs[0] as FakeTensor;
      const [rows, width] = frames.shape as [number, number];
      for (let r = 0; r < rows; r++) {
        let silent = true;
        for (let c = 0; c < width && silent; c++) silent = frames.getElement(r * width + c) === 0;
        outputs[0]!.setElement(r * 2, silent ? 1 : 0);
      }
    },
  });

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

    expect(await stt.transcribe(speech(1))).toBe('hello world');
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
    const text = await stt.transcribe(audio);

    expect(text).toBe('hello world hello world');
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
});
