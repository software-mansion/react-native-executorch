/**
 * The fake `__rnexecutorch_jsi__` global.
 *
 * Everything in `src/` bottoms out here, so the depth of this object decides
 * what the TypeScript suites can actually exercise. Rather than stubbing each
 * call per test — which would only ever assert against the stub — this
 * implements the native contract in JavaScript: tensors hold real data, the
 * operators compute real values, and `loadModel` returns a program a test has
 * described (its schema, and optionally what `execute` writes into the output
 * tensors). Task pipelines therefore run end to end.
 *
 * The C++ side of the same contract is covered by the GoogleTest suites under
 * `cpp/tests/`; what these suites own is the TypeScript above it.
 */
import { TextDecoder } from 'util';
import type { ConcreteDim, ModelSpec } from '../../src/core/schema';
import type { LoadModelOptions, ModelSource } from '../../src/core/model';
import type { DType } from '../../src/core/tensor';
import { FakeTensor, tensorTracker } from './fakeTensor';
import { cv, fakePhonemizer, llm, math, speech } from './fakeOps';

// ============================================================================
// Models
// ============================================================================

/**
 * What `execute` does: reads the inputs and fills the pre-allocated outputs.
 * A method with non-tensor outputs (an `Int`, a `Bool`) returns them instead,
 * as the native `execute` does.
 */
export type FakeExecute = (
  methodName: string,
  inputs: readonly unknown[],
  outputs: readonly FakeTensor[]
) => readonly unknown[] | void;

/** A program `loadModel` can return. */
export type FakeProgram = {
  /** The exported schema, as the native loader would derive it. */
  schema: ModelSpec<ConcreteDim>;
  /** Per-method backends. Defaults to `XnnpackBackend` for every method. */
  backends?: Record<string, readonly string[]>;
  /** Output producer. Defaults to leaving the output tensors untouched. */
  execute?: FakeExecute;
};

const programs = new Map<ModelSource, FakeProgram>();
const liveModels = new Set<FakeModel>();
const executions: { path: string; methodName: string }[] = [];

class FakeModel {
  readonly path?: string;
  readonly schema: ModelSpec<ConcreteDim>;
  readonly backends: Record<string, readonly string[]>;
  private readonly program: FakeProgram;
  private disposed = false;

  constructor(path: string | undefined, program: FakeProgram) {
    this.path = path;
    this.program = program;
    this.schema = program.schema;
    this.backends =
      program.backends ??
      Object.fromEntries(Object.keys(program.schema).map((m) => [m, ['XnnpackBackend']]));
    liveModels.add(this);
  }

  execute(methodName: string, inputs: unknown[], outputTensors: FakeTensor[]): unknown[] {
    if (this.disposed) throw new Error(`execute: model '${this.path}' has been disposed`);
    if (!this.schema[methodName]) {
      throw new Error(`execute: method '${methodName}' is not exported by '${this.path}'`);
    }
    executions.push({ path: this.path ?? '(callback source)', methodName });
    const values = this.program.execute?.(methodName, inputs, outputTensors);
    return values ? [...values] : outputTensors;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    liveModels.delete(this);
  }
}

// ============================================================================
// Tokenizers
// ============================================================================

/** A tokenizer `loadTokenizer` can return. */
export type FakeVocabulary = {
  /** Token strings, indexed by id. */
  tokens: readonly string[];
  /** Optional encoder for tests that need added tokens to match without whitespace. */
  encode?: (text: string) => readonly number[];
  /** Optional raw decoded bytes per id, for testing split UTF-8 tokens. */
  tokenBytes?: readonly (readonly number[])[];
  /** Ids prepended to every `encode` result (e.g. a BOS token). */
  prefix?: readonly number[];
  /** Ids appended to every `encode` result (e.g. an EOS token). */
  suffix?: readonly number[];
  /** Ids skipped by `decode` when `skipSpecialTokens` is set. */
  specialIds?: readonly number[];
  /**
   * Appends unknown words to `tokens` on `encode` instead of mapping them to
   * `0`, so any text round-trips through `encode`/`decode`. The `tokens`
   * array is mutated in place, which lets a test resolve the ids it was given.
   */
  open?: boolean;
  /**
   * Decodes by concatenating token strings, which then carry their own
   * whitespace, as BPE and SentencePiece vocabularies do. Without it tokens
   * are words and decode joins them with spaces.
   */
  concat?: boolean;
  /**
   * Strips one leading space from every decoded string, like a SentencePiece
   * decoder chain ending in `Strip(start=1)` (e.g. EuroLLM).
   */
  stripStart?: boolean;
  /**
   * Byte fallback, as SentencePiece vocabularies have it: `encode` writes a
   * word missing from `tokens` as the `<0xNN>` tokens of its UTF-8 bytes
   * (which `tokens` must hold), and `decode` reads a run of them back as the
   * text they spell.
   */
  byteFallback?: boolean;
};

const BYTE_TOKEN = /^<0x([0-9A-F]{2})>$/;

const vocabularies = new Map<string, FakeVocabulary>();
const liveTokenizers = new Set<string>();

/**
 * Builds a fake tokenizer.
 *
 * The methods are closures rather than prototype methods on purpose: a native
 * JSI host object's properties are self-contained `jsi::Function`s that capture
 * the tokenizer, so they keep working when detached — and the library relies on
 * that (`createTokenizer` passes `tokenizer.encode` straight to `wrapAsync`).
 * Prototype methods would lose `this` and fail on a contract the real object
 * honors.
 * @param path The tokenizer path.
 * @param vocabulary The vocabulary to serve.
 * @returns The fake tokenizer.
 */
function createFakeTokenizer(path: string, vocabulary: FakeVocabulary) {
  let disposed = false;
  liveTokenizers.add(path);

  const assertLive = (op: string): void => {
    if (disposed) throw new Error(`${op}: tokenizer '${path}' has been disposed`);
  };

  const decode = (
    tokens: Int32Array,
    skipSpecialTokens: boolean,
    streaming: boolean
  ): string | undefined => {
    assertLive(streaming ? 'tryDecode' : 'decode');
    const special = new Set(vocabulary.specialIds ?? []);
    const ids = [...tokens].filter((id) => !(skipSpecialTokens && special.has(id)));
    if (vocabulary.tokenBytes) {
      const bytes = Uint8Array.from(ids.flatMap((id) => [...(vocabulary.tokenBytes![id] ?? [])]));
      // Valid byte streams are enough for runner tests. The native boundary
      // tests cover the production UTF-8 completeness check itself.
      try {
        return new TextDecoder('utf-8', { fatal: streaming }).decode(bytes);
      } catch {
        return undefined;
      }
    }
    const pieces: string[] = [];
    let bytes: number[] = [];
    // The trailing `undefined` closes a run of byte tokens that ends the text.
    for (const id of [...ids, undefined]) {
      const token = id === undefined ? '' : (vocabulary.tokens[id] ?? '');
      const byte = vocabulary.byteFallback ? BYTE_TOKEN.exec(token) : null;
      if (byte) {
        bytes.push(parseInt(byte[1]!, 16));
        continue;
      }
      if (bytes.length > 0) {
        // A run cut inside a character is not text yet, as for `tokenBytes`.
        try {
          pieces.push(
            new TextDecoder('utf-8', { fatal: streaming }).decode(Uint8Array.from(bytes))
          );
        } catch {
          return undefined;
        }
        bytes = [];
      }
      pieces.push(token);
    }
    const text = pieces.filter(Boolean).join(vocabulary.concat ? '' : ' ');
    return vocabulary.stripStart ? text.replace(/^ /, '') : text;
  };

  return {
    path,

    /**
     * Whitespace tokenization against the vocabulary; unknown words map to 0.
     */
    encode: (text: string): Int32Array => {
      assertLive('encode');
      if (vocabulary.encode) return Int32Array.from(vocabulary.encode(text));
      const words = text.split(/\s+/).filter(Boolean);
      const ids = words.flatMap((word) => {
        const id = vocabulary.tokens.indexOf(word);
        if (id === -1 && vocabulary.byteFallback) {
          return Array.from(new TextEncoder().encode(word), (byte) =>
            vocabulary.tokens.indexOf(`<0x${byte.toString(16).toUpperCase().padStart(2, '0')}>`)
          );
        }
        if (id !== -1 || !vocabulary.open) return Math.max(0, id);
        return (vocabulary.tokens as string[]).push(word) - 1;
      });
      return Int32Array.from([...(vocabulary.prefix ?? []), ...ids, ...(vocabulary.suffix ?? [])]);
    },

    decode: (tokens: Int32Array, skipSpecialTokens = true): string => {
      return decode(tokens, skipSpecialTokens, false)!;
    },

    tryDecode: (tokens: Int32Array, skipSpecialTokens = true): string | undefined =>
      decode(tokens, skipSpecialTokens, true),

    getVocabSize: (): number => {
      assertLive('getVocabSize');
      return vocabulary.tokens.length;
    },

    idToToken: (id: number): string => {
      assertLive('idToToken');
      const token = vocabulary.tokens[id];
      if (token === undefined) throw new Error(`idToToken: id ${id} is out of range`);
      return token;
    },

    tokenToId: (token: string): number => {
      assertLive('tokenToId');
      const id = vocabulary.tokens.indexOf(token);
      if (id === -1) throw new Error(`tokenToId: token '${token}' is not in the vocabulary`);
      return id;
    },

    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      liveTokenizers.delete(path);
    },
  };
}

// ============================================================================
// The global
// ============================================================================

let registeredBackends: string[] = ['XnnpackBackend', 'CoreMLBackend'];

const jsi = {
  isEmulator: false,
  qnnHtpArch: undefined as string | undefined,

  createTensor: (shape: number[], dtype: DType) => new FakeTensor(dtype, shape),

  loadModel: (source: ModelSource, _options?: LoadModelOptions) => {
    // Callback sources are registered by identity. Native byte reads and the
    // initialization-only lifetime contract are exercised by the C++ suites.
    const path =
      typeof source === 'string'
        ? source
        : 'programPath' in source
          ? source.programPath
          : undefined;
    const program = programs.get(source) ?? (path === undefined ? undefined : programs.get(path));
    if (!program) {
      throw new Error(`loadModel: no program registered at '${path}' (register one via fakeJsi)`);
    }
    return new FakeModel(path, program);
  },

  getExecuTorchRegisteredBackends: () => [...registeredBackends],

  math,
  cv,
  speech,
  llm,
  nlp: {
    loadTokenizer: (path: string) => {
      const vocabulary = vocabularies.get(path);
      if (!vocabulary) {
        throw new Error(`loadTokenizer: no vocabulary registered at '${path}'`);
      }
      return createFakeTokenizer(path, vocabulary);
    },
  },
};

/**
 * Installs the fake under its real global name. Called once from the Jest
 * setup file: `src/native/bridge.ts` captures `globalThis.__rnexecutorch_jsi__`
 * into a module-level `const` at import time, so the object identity must stay
 * stable for the whole run — `reset()` clears state in place rather than
 * swapping the global.
 */
export function installFakeJsi(): void {
  // eslint-disable-next-line camelcase
  (globalThis as Record<string, unknown>).__rnexecutorch_jsi__ = jsi;
}

export const fakeJsi = {
  /**
   * Makes `loadModel(source)` succeed and return `program`.
   * @param source The model source a pipeline will be pointed at.
   * @param program The schema, backends and `execute` behavior to serve.
   */
  registerModel(source: ModelSource, program: FakeProgram): void {
    programs.set(source, program);
  },

  /**
   * Makes `loadTokenizer(path)` succeed and return a tokenizer over `vocabulary`.
   * @param path The tokenizer path a pipeline will be pointed at.
   * @param vocabulary The vocabulary to serve.
   */
  registerTokenizer(path: string, vocabulary: FakeVocabulary): void {
    vocabularies.set(path, vocabulary);
  },

  /** @returns Languages of phonemizers that were created and not disposed. */
  livePhonemizers(): string[] {
    return fakePhonemizer.live();
  },

  /**
   * Overrides what `getRegisteredBackends()` reports.
   * @param backends The backend names to report.
   */
  setRegisteredBackends(backends: string[]): void {
    registeredBackends = backends;
  },

  /**
   * Sets the emulator flag the native installer would provide.
   * @param value Whether the fake reports running on an emulator.
   */
  setIsEmulator(value: boolean): void {
    jsi.isEmulator = value;
  },

  /**
   * Sets the Hexagon version the native installer would report for QNN.
   * @param value The version (e.g. `'v81'`), or `undefined` for a device that
   * cannot run QNN models.
   */
  setQnnHtpArch(value: string | undefined): void {
    jsi.qnnHtpArch = value;
  },

  /** @returns Every `execute` call made so far, in order. */
  executions(): readonly { path: string; methodName: string }[] {
    return executions;
  },

  /** @returns Paths of models that were loaded and not disposed. */
  liveModels(): string[] {
    return [...liveModels].map((model) => model.path ?? '(callback source)').sort();
  },

  /** @returns Paths of tokenizers that were loaded and not disposed. */
  liveTokenizers(): string[] {
    return [...liveTokenizers].sort();
  },

  /** @returns How many tensors are allocated and not disposed. */
  liveTensors(): number {
    return tensorTracker.liveCount();
  },

  /** @returns A readable description of every tensor still allocated. */
  liveTensorDescriptions(): string[] {
    return tensorTracker.liveDescriptions();
  },

  /** Clears every registration and tracker. Runs automatically between tests. */
  reset(): void {
    programs.clear();
    vocabularies.clear();
    liveModels.clear();
    liveTokenizers.clear();
    executions.length = 0;
    registeredBackends = ['XnnpackBackend', 'CoreMLBackend'];
    jsi.isEmulator = false;
    jsi.qnnHtpArch = undefined;
    fakePhonemizer.reset();
    llm.reset();
    tensorTracker.reset();
  },
};
