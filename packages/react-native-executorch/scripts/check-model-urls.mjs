#!/usr/bin/env node
// Sends a HEAD request to every model URL exported from src/models.ts and
// fails if any of them does not resolve. Run it before tagging a release:
// a URL whose HuggingFace tag is missing breaks that model for every user.
//
//   node scripts/check-model-urls.mjs
//
// models.ts and constants.ts are evaluated for real (Node strips the types);
// every other import is replaced with an inert stub, since none of them feed
// into a URL. QNN URLs are checked for the default Hexagon arch only.
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const REAL = new Set(['models.ts', 'constants.ts'].map((f) => path.join(SRC, f)));
const STUB = 'stub:module';

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith('file:') && specifier.startsWith('.')) {
      const file = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      for (const candidate of [file, `${file}.ts`]) {
        if (REAL.has(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    if (context.parentURL && REAL.has(fileURLToPath(context.parentURL))) {
      return { url: STUB, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === STUB) {
      // Any named import resolves to an empty object; models.ts only reads
      // optional fields (rnexecutorchJsi.qnnHtpArch) and calls
      // getRegisteredBackends inside a try.
      const source = `const s = new Proxy({}, { get: (_, k) => k === 'then' ? undefined : s });
export default s;
export const Platform = { OS: 'android' }, rnexecutorchJsi = {}, getRegisteredBackends = () => [];
export const WHISPER_LANGUAGES = [];`;
      return { format: 'module', source, shortCircuit: true };
    }
    if (url.startsWith('file:') && REAL.has(fileURLToPath(url))) {
      return next(url, { ...context, format: 'module-typescript' });
    }
    return next(url, context);
  },
});

const models = await import(pathToFileURL(path.join(SRC, 'models.ts')).href);

const urls = new Set();
const seen = new WeakSet();
(function walk(value) {
  if (typeof value === 'string') {
    if (value.startsWith('https://')) urls.add(value);
  } else if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    Object.values(value).forEach(walk);
  }
})(models);

const failures = [];
const queue = [...urls].sort();
const CONCURRENCY = 16;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let url; (url = queue.shift()); ) {
      let status;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          status = (await fetch(url, { method: 'HEAD', redirect: 'follow' })).status;
          if (status !== 429 && status < 500) break;
        } catch (e) {
          status = e.cause?.code ?? e.message;
        }
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
      if (status !== 200) failures.push(`${status} ${url}`);
    }
  })
);

console.log(`Checked ${urls.size} model URLs.`);
if (failures.length) {
  console.error(`${failures.length} did not resolve:\n${failures.sort().join('\n')}`);
  process.exit(1);
}
