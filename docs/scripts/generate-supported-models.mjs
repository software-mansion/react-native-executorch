import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { BACKEND_LABELS, readModelRegistry } from './tasks/model-registry.mjs';
import { readAddedIn } from './tasks/model-history.mjs';

// Writes the Supported Models page from the `models` registry, so the list
// moves with the library instead of being kept by hand. The page is generated
// on every build and is not committed; `yarn docs:version` freezes a copy of it
// into the versioned docs.

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = join(__dirname, '..', 'docs', '01-fundamentals', '04-supported-models.md');

const FRONT_MATTER = `---
title: Supported Models
slug: /fundamentals/supported-models
description: 'Every pre-exported model in the React Native ExecuTorch registry, by task: LLMs and VLMs, speech, computer vision, embeddings and retrieval, with backends and precisions.'
keywords:
  [
    react native executorch,
    supported models,
    on-device llm,
    whisper,
    yolo,
    depth anything,
    colbert,
    xnnpack,
    core ml,
    mlx,
    vulkan,
  ]
---`;

function cell(text) {
  return text.replaceAll('|', '\\|');
}

function render(tasks, addedIn) {
  const lines = [
    FRONT_MATTER,
    '',
    '# Supported Models',
    '',
    'Every model below ships pre-exported in the [`models`](./02-downloading-models.md) registry and downloads on first use. The backends are XNNPACK (CPU, iOS and Android), Core ML and MLX (iOS), Vulkan (Android GPU), and [QNN](../03-core-and-advanced/08-native-libraries.md#qnn) (Android NPU, opt-in). `DEFAULT` picks the fastest one the device can run. Any other ExecuTorch `.pte` can be loaded too, see [Exporting Custom Models](../03-core-and-advanced/07-exporting-custom-models.md).',
    '',
  ];
  for (const task of tasks) {
    lines.push(`## ${task.title}`, '');
    const bench = task.bench
      ? ` · [Benchmarks](../04-benchmarks/01-benchmarks.mdx#${task.bench})`
      : '';
    lines.push(`[Guide](../${task.doc})${bench}`, '');
    if (task.note) lines.push(task.note, '');
    lines.push(
      `| Model | Description | Backends | Precisions |${addedIn ? ' Added in |' : ''}`,
      `| :-- | :-- | :-- | :-- |${addedIn ? ' :-- |' : ''}`
    );
    for (const model of task.models) {
      let description = model.description;
      if (model.modalities.length > 0)
        description += ` Inputs: text, ${model.modalities.join(', ')}.`;
      if (model.variants.length > 0) description += ` Variants: ${model.variants.join(', ')}.`;
      lines.push(
        `| \`${model.path}\` | ${cell(description)} | ${model.backends.map((b) => BACKEND_LABELS[b]).join(', ')} | ${model.precisions.join(', ')} |${addedIn ? ` ${addedIn.get(model.path) ?? 'next'} |` : ''}`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

const tasks = readModelRegistry();
const addedIn = readAddedIn(tasks.flatMap((task) => task.models.map((model) => model.path)));
writeFileSync(OUT_PATH, render(tasks, addedIn), 'utf8');
console.log(`Generated ${OUT_PATH}`);
