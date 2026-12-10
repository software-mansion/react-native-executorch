import { Platform } from 'react-native';
import RNBlobUtil from 'react-native-blob-util';
import {
  createGemmaEmbedder,
  profiler,
  type GemmaEmbedder,
  type GemmaEmbeddingPart,
} from 'react-native-executorch';

import BenchProbe from '../benchmarks/modules/bench-probe';
import { footprintMb, sampleDuring } from '../benchmarks/src/memory';
import { summarize } from '../benchmarks/src/stats';

const { fs } = RNBlobUtil;
const TIMED_RUNS = 5;
const MEMORY_RUNS = 3;

export const DEFAULT_PROMPT = 'Describe the visual and spoken content.';

export async function getFixtureDirectory() {
  const root = (Platform.OS === 'android' && fs.dirs.SDCardDir) || fs.dirs.DocumentDir;
  return `${root}/embedding-gemma`;
}

function embeddingNorm(vector: Float32Array) {
  if (vector.length !== 768 || !vector.every(Number.isFinite)) {
    throw new Error('Expected 768 finite embedding values.');
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (Math.abs(norm - 1) > 0.01) {
    throw new Error(`Expected a unit embedding, received norm ${norm}.`);
  }
  return norm;
}

async function preparePrompts(directory: string, text: string) {
  const { width, height } = JSON.parse(await fs.readFile(`${directory}/cat.json`, 'utf8'));
  const pixels = Uint8Array.from(await fs.readFile(`${directory}/cat.rgb`, 'ascii'));
  const audio = Uint8Array.from(await fs.readFile(`${directory}/jfk.pcm`, 'ascii'));
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    pixels.length !== width * height * 3
  ) {
    throw new Error('cat.json dimensions must match the RGB bytes in cat.rgb.');
  }
  const image: GemmaEmbeddingPart = {
    kind: 'image',
    image: { data: pixels, width, height, format: 'rgb', layout: 'hwc' },
  };
  const speech: GemmaEmbeddingPart = {
    kind: 'audio',
    samples: new Float32Array(audio.buffer),
  };
  return {
    Text: text,
    Image: [image],
    Audio: [speech],
    Mixed: [{ kind: 'text', text }, image, speech],
  } satisfies Record<string, string | GemmaEmbeddingPart[]>;
}

async function measurePrompt(
  embedder: GemmaEmbedder,
  modelPath: string,
  prompt: string | GemmaEmbeddingPart[]
) {
  const thermalBefore = BenchProbe.thermalState();
  const firstStarted = performance.now();
  const first = await embedder.embed(prompt);
  const firstMs = performance.now() - firstStarted;
  embeddingNorm(first);
  await embedder.embed(prompt); // One additional warmup after the first invocation.

  profiler.reset();
  const durations: number[] = [];
  let embedding = first;
  for (let run = 0; run < TIMED_RUNS; run++) {
    const started = performance.now();
    embedding = await embedder.embed(prompt);
    durations.push(performance.now() - started);
  }
  const thermalAfter = BenchProbe.thermalState();
  const profile = profiler.get(modelPath);
  const execMs = Object.values(profile).reduce((sum, method) => sum + method.totalMs, 0);
  if (execMs <= 0) {
    throw new Error('ExecuTorch profiling is unavailable in this build.');
  }

  const totalMs = durations.reduce((sum, duration) => sum + duration, 0);
  const { memory } = await sampleDuring(async () => {
    for (let run = 0; run < MEMORY_RUNS; run++) {
      await embedder.embed(prompt);
    }
  });

  return {
    firstMs,
    latencyMs: summarize(durations),
    execMeanMs: execMs / TIMED_RUNS,
    execPercent: (100 * execMs) / totalMs,
    methods: Object.fromEntries(
      Object.entries(profile).map(([method, { count, totalMs: methodMs }]) => [
        method,
        { callsPerRun: count / TIMED_RUNS, meanMs: methodMs / TIMED_RUNS },
      ])
    ),
    memory,
    thermalBefore,
    thermalAfter,
    outputLength: embedding.length,
    outputNorm: embeddingNorm(embedding),
  };
}

export async function runExample(
  directory: string,
  text: string,
  onProgress: (name: string) => void
) {
  const metadata = { device: BenchProbe.deviceInfo(), thermalAtStart: BenchProbe.thermalState() };
  const modelPath = `${directory}/model.pte`;
  const tokenizerPath = `${directory}/tokenizer.json`;
  const prompts = await preparePrompts(directory, text);
  const modelBytes = Number((await fs.stat(modelPath)).size);
  onProgress('Loading model');
  const {
    result: { embedder, loadMs },
    memory: loadMemory,
  } = await sampleDuring(async () => {
    const started = performance.now();
    const loaded = await createGemmaEmbedder({ modelPath, tokenizerPath });
    return { embedder: loaded, loadMs: performance.now() - started };
  });

  try {
    const cases: Record<string, Awaited<ReturnType<typeof measurePrompt>>> = {};
    for (const [name, prompt] of Object.entries(prompts)) {
      onProgress(`Measuring ${name.toLowerCase()}`);
      cases[name] = await measurePrompt(embedder, modelPath, prompt);
    }
    return {
      ...metadata,
      modelBytes,
      loadMs,
      loadMemory,
      peakMb: Math.max(
        loadMemory.peakMb,
        ...Object.values(cases).map(({ memory }) => memory.peakMb)
      ),
      loadedMb: loadMemory.endMb,
      beforeDisposeMb: footprintMb(),
      cases,
    };
  } finally {
    embedder.dispose();
  }
}
