import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';

// Load the real driver without booting React Native. The doubles deliberately
// expose only the current runner stats, so obsolete stats fields fail the test.
function fixture({ suite, runnerOverrides, preprocessorOverrides } = {}) {
  const state = { resets: 0, clears: 0, disposed: 0, pos: 0, tokens: 64, promptTokens: 12 };
  const preprocessor = {
    process(history, lastKMessages) {
      assert.equal(history.length, 1);
      assert.equal(lastKMessages, 1);
      assert.equal(history[0].role, 'user');
      assert.equal(history[0].content, 'List three uses for a paperclip.');
      return 'formatted independent prompt';
    },
    clear() {
      state.clears++;
    },
    dispose() {
      state.disposed++;
    },
  };
  const runner = {
    reset() {
      state.resets++;
      state.pos = 0;
    },
    generate(prompt, options, onToken) {
      assert.equal(state.pos, 0, 'each generation must start with an empty KV cache');
      assert.equal(prompt, 'formatted independent prompt');
      assert.equal(options.maxNewTokens, 64);
      assert.equal(options.temperature, 0);
      assert.equal(options.ignoreEos, true);
      state.pos += state.tokens;
      onToken('first');
      return {
        numTokens: state.tokens,
        durationMs: 100,
        tokensPerSecond: 640,
        prefill: { numTokens: state.promptTokens, durationMs: 3, tokensPerSecond: 4000 },
      };
    },
    dispose() {
      state.disposed++;
    },
  };
  Object.assign(runner, runnerOverrides?.(state));
  Object.assign(preprocessor, preprocessorOverrides?.(state));
  const library = {
    createResourceScope() {
      const owned = [];
      return {
        track(value) {
          owned.push(value);
          return value;
        },
        dispose() {
          owned
            .splice(0)
            .reverse()
            .forEach((value) => value.dispose());
        },
      };
    },
    defaultWorkletRuntime: {},
    wrapAsync:
      (fn) =>
      async (...args) =>
        fn(...args),
    nlp: {
      loadTokenizer: () => ({
        encode: (text) => Array(text.trim().split(/\s+/).length),
        dispose: () => state.disposed++,
      }),
    },
    llm: {
      parseTokenizerConfig: () => ({ chatTemplate: 'test' }),
      createChatPreprocessor: () => preprocessor,
      createLLMRunner: async () => runner,
    },
  };
  const inputs = {
    syntheticWaveform: () => [],
    LLM_PROMPT: 'List three uses for a paperclip.',
    LLM_MAX_NEW_TOKENS: 64,
    llmLongPrompt: (words) => `long:${words}`,
  };
  const exports = {};
  const code = transpileModule(
    readFileSync(new URL('../src/drivers.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }
  ).outputText;
  runInNewContext(code, {
    exports,
    performance,
    require: (name) =>
      name === 'react-native-executorch'
        ? library
        : name === 'react-native-blob-util'
          ? { default: { fs: { readFile: async () => '{}' } } }
          : inputs,
  });
  return { state, driver: exports.driverFor({ task: 'llm', model: 'test' }, suite) };
}

test('LLM iterations retain a fixed prompt, reset KV state, and report current stats', async () => {
  const { state, driver } = fixture();
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    const run = driver.runAsync(instance);
    for (let i = 0; i < 30; i++) assert.equal(await run(), 64);
    assert.equal(state.resets, 30);
    assert.equal(state.clears, 30);
    const detail = driver.detail(instance);
    assert.equal(detail.promptTokens, 12);
    assert.equal(detail.prefillMs, 3);
    assert.ok(Number.isFinite(detail.timeToFirstTokenMs));
    assert.ok(detail.timeToFirstTokenMs >= 0);
  } finally {
    instance.dispose();
  }
  assert.equal(state.disposed, 2);
});

test('LLM iterations reject a changed token count or growing prompt', async () => {
  const { state, driver } = fixture();
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    const run = driver.runAsync(instance);
    await run();
    state.tokens = 63;
    await assert.rejects(run(), /workload changed/);
    state.tokens = 64;
    state.promptTokens = 13;
    await assert.rejects(run(), /workload changed/);
    assert.equal(state.clears, 3, 'prompt resources must be cleared after rejected iterations');
  } finally {
    instance.dispose();
  }
});

function rewindFixture() {
  const rewindPositions = [];
  return {
    rewindPositions,
    ...fixture({
      suite: 'llm-rewind',
      preprocessorOverrides: () => ({ process: () => 'formatted prompt' }),
      runnerOverrides: (state) => ({
        reset(target = 0) {
          rewindPositions.push(target);
          state.pos = target;
        },
        getKVCacheState() {
          return { pos: state.pos, maxContextLen: 2048, remainingTokens: 2048 - state.pos };
        },
        prefill(input) {
          const numTokens = input === 'formatted prompt' ? 18 : input.trim().split(/\s+/).length;
          state.pos += numTokens;
          return { numTokens };
        },
        generate(prompt, options, onToken) {
          assert.equal(state.pos, 18);
          assert.equal(options.maxNewTokens, 16);
          assert.equal(options.temperature, 0);
          assert.equal(options.ignoreEos, true);
          state.pos += 16;
          onToken(state.staleRewind && rewindPositions.at(-1) === 18 ? 'changed' : 'same');
          return { numTokens: 16 };
        },
      }),
    }),
  };
}

test('LLM rewind replay checks a long divergent prefill and full reset', async () => {
  const { state, driver, rewindPositions } = rewindFixture();
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    assert.ok((await driver.runAsync(instance)()) > 1024);
    assert.deepEqual(rewindPositions, [0, 18, 0]);
    assert.equal(driver.detail(instance).cacheCapacity, 2048);
    assert.equal(state.clears, 1);
  } finally {
    instance.dispose();
  }
  assert.equal(state.disposed, 3);
});

test('LLM rewind replay reports changed generation after restoring the position', async () => {
  const { state, driver } = rewindFixture();
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    state.staleRewind = true;
    await assert.rejects(driver.runAsync(instance)(), /Decoded pieces changed after rewind/);
    assert.equal(state.clears, 1);
  } finally {
    instance.dispose();
  }
});

test('LLM prefill sweep times each length after one untimed prefill', async () => {
  const prefills = [];
  const { state, driver } = fixture({
    runnerOverrides: (state) => ({
      getKVCacheState: () => ({ pos: state.pos, maxContextLen: 2048, remainingTokens: 2048 }),
      prefill(prompt) {
        prefills.push(prompt);
        return { numTokens: prompt === 'long' ? 1000 : 130, durationMs: prefills.length };
      },
    }),
    preprocessorOverrides: () => ({
      process: (history) => (history[0].content === 'long:750' ? 'long' : 'short'),
    }),
  });
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    const sweep = await driver.prefillSweep(instance);
    assert.deepEqual(JSON.parse(JSON.stringify(sweep)), {
      short: { tokens: 130, samplesMs: [2, 3, 4] },
      long: { tokens: 1000, samplesMs: [6, 7, 8] },
    });
    assert.equal(prefills.length, 8);
    assert.equal(state.clears, 2);
  } finally {
    instance.dispose();
  }
});

function memoryFixture(maxContextLen) {
  const contents = [];
  const { driver } = fixture({
    runnerOverrides: (state) => ({
      getKVCacheState: () => ({ pos: state.pos, maxContextLen, remainingTokens: maxContextLen }),
      generate(prompt, options) {
        assert.equal(options.maxNewTokens, 8);
        state.pos = 0;
        return { numTokens: 8 };
      },
    }),
    preprocessorOverrides: () => ({
      process: (history) => {
        contents.push(history[0].content);
        return 'prompt';
      },
    }),
  });
  return { contents, driver };
}

test('LLM memory pass cycles through prompt lengths', async () => {
  const { contents, driver } = memoryFixture(2048);
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    const run = driver.memoryRunAsync(instance);
    for (let i = 0; i < 6; i++) assert.equal(await run(), 8);
    assert.deepEqual(
      [...contents],
      [
        'List three uses for a paperclip.',
        'long:100',
        'long:250',
        'long:500',
        'long:750',
        'List three uses for a paperclip.',
      ]
    );
  } finally {
    instance.dispose();
  }
});

test('LLM memory pass skips prompts the KV cache cannot hold', async () => {
  const { contents, driver } = memoryFixture(600);
  const instance = await driver.create({ tokenizerConfigPath: 'test' });
  try {
    const run = driver.memoryRunAsync(instance);
    for (let i = 0; i < 4; i++) assert.equal(await run(), 8);
    assert.deepEqual(
      [...contents],
      [
        'List three uses for a paperclip.',
        'long:100',
        'long:250',
        'List three uses for a paperclip.',
      ]
    );
  } finally {
    instance.dispose();
  }
});
