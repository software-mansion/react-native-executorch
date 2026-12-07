# Migrating from v0.9.x

React Native ExecuTorch v1.0.0 builds on the architecture introduced in v0.10.0. This architecture replaces the monolithic native modules in v0.9.x with two layers: a flexible, lower-level Core API for raw model execution and tensor operations, and transparent, end-to-end pipeline implementations in TypeScript topped with declarative React hooks.

While the new API is not backwards-compatible with v0.9.x, the library provides **100% functional parity**: every single task, model, and capability supported in v0.9.x is supported in v1.0.0, alongside numerous new models and features.

Starting in v0.10.0, the `react-native-executorch/legacy` entry point let apps continue using the v0.9.x API. v1.0.0 removes that entry point. If your app uses the v0.9.x API directly or through `react-native-executorch/legacy`, update your imports and migrate your calls to the v1.0 API before upgrading.

If you need more time to migrate, use v0.11.1 as an intermediate step. Keep using `react-native-executorch/legacy` for tasks that still use the legacy API and move one task at a time to the main `react-native-executorch` entry point. Model support changes little between v0.11.1 and v1.0.0, so you can migrate most model integrations on v0.11.1. Upgrade to v1.0.0 once all calls use the new API.

## Migrating to the New Architecture[​](#migrating-to-the-new-architecture "Direct link to Migrating to the New Architecture")

Migrating to the new v1.0 API gives you access to transparent pipelines, deterministic memory management, worklet-safe thread dispatch, and lower-level runtime primitives.

## Dependencies[​](#dependencies "Direct link to Dependencies")

In v1.0, resource fetching and threading have been built directly into the core runtime:

* **Satellite fetcher packages are removed**: You no longer need `@software-mansion/react-native-executorch-bare-resource-fetcher` or `expo-resource-fetcher`. Download management is powered directly by [`react-native-blob-util`](https://github.com/RonRadtke/react-native-blob-util).
* **Manual initialization is gone**: You no longer call `initExecutorch(...)`. The runtime and fetcher initialize on demand.
* **Worklet threading**: Added [`react-native-worklets`](https://github.com/software-mansion/react-native-worklets) as a core peer dependency to allow synchronous native operations to run smoothly off the JavaScript thread.

- npm
- yarn
- pnpm

```bash
# 1. Uninstall legacy fetcher adapters if present
npm uninstall @software-mansion/react-native-executorch-bare-resource-fetcher @software-mansion/react-native-executorch-expo-resource-fetcher

# 2. Install v1.0 and peer dependencies
npm install react-native-executorch react-native-worklets react-native-blob-util

```

```bash
# 1. Uninstall legacy fetcher adapters if present
yarn remove @software-mansion/react-native-executorch-bare-resource-fetcher @software-mansion/react-native-executorch-expo-resource-fetcher

# 2. Install v1.0 and peer dependencies
yarn add react-native-executorch react-native-worklets react-native-blob-util

```

```bash
# 1. Uninstall legacy fetcher adapters if present
pnpm remove @software-mansion/react-native-executorch-bare-resource-fetcher @software-mansion/react-native-executorch-expo-resource-fetcher

# 2. Install v1.0 and peer dependencies
pnpm add react-native-executorch react-native-worklets react-native-blob-util

```

## Old vs. New: What Changed and Why[​](#old-vs-new-what-changed-and-why "Direct link to Old vs. New: What Changed and Why")

React Native ExecuTorch v1.0 achieves **100% functional parity** with v0.9: every computer vision model, speech model, tokenizer, and LLM supported in v0.9 is supported in v1.0 with matching or better performance.

Crucially, v1.0 provides **vastly broader hardware backend coverage** than v0.9. While v0.9 primarily relied on XNNPACK on CPU with limited delegate support, v1.0 deeply integrates first-class hardware acceleration delegates across both platforms — including **Core ML** (leveraging Apple Neural Engine & GPU on iOS), **MLX** (Apple Metal compute shaders for high-performance LLMs on Apple silicon), **Vulkan** (mobile GPU acceleration on Android), and optimized **XNNPACK**. Models take direct advantage of available device silicon, delivering faster inference times, reduced thermal throttling, and lower battery consumption.

However, the internal mechanics and Developer Experience have been fundamentally redesigned:

### Modular TypeScript Building Blocks vs. Opaque C++ Modules[​](#modular-typescript-building-blocks-vs-opaque-c-modules "Direct link to Modular TypeScript Building Blocks vs. Opaque C++ Modules")

* **In v0.9 (Legacy)**: Each task was an opaque, tightly coupled native C++ module (`ClassificationModule`, `OCRModule`, `LLMRunner`). Preprocessing, inference, and postprocessing were buried in native code with rigid boundaries. If your model or workflow didn't fit a pre-packaged module, reverse-engineering its contracts required digging through multiple native abstraction layers, and customizing it was practically impossible without modifying C++ source code.

* **In v1.0 (New)**: Pipelines are **composed from modular building blocks entirely in TypeScript**. Users and library maintainers build with the exact same tools: the native layer provides only fast operator primitives ([`cv`, `math`, `nlp`, `speech`](https://docs.swmansion.com/react-native-executorch/docs/core-and-advanced/operations-and-utilities.md)), while task orchestration is plain, readable TypeScript built on top of the [lower-level Core API](https://docs.swmansion.com/react-native-executorch/docs/category/core--advanced.md).

  <!-- -->

  * **Inspectability**: You can navigate into any pipeline with your IDE's 'Go to Definition' and read every transformation step directly in TypeScript — no hidden native logic.
  * **Developer Freedom**: You can swap, tweak, or reorder any step (e.g. adjust normalization, custom non-maximum suppression, or multi-model chaining) without writing a single line of C++.
  * **Maintainability & Loose Coupling**: Decoupling the orchestration layer from the native runtime removes the friction of tight coupling. Adding new features, maintaining existing pipelines, and contributing custom architectures is vastly simpler for both library maintainers and users alike.

### Deterministic Native Memory vs. Implicit Cleanup[​](#deterministic-native-memory-vs-implicit-cleanup "Direct link to Deterministic Native Memory vs. Implicit Cleanup")

* **In v0.9 (Legacy)**: Memory allocation was implicit and tied to native module handles. If model construction failed midway or references lingered across component remounts, native memory could leak silently.
* **In v1.0 (New)**: Native tensors and models follow an explicit lifecycle contract. Resources provide an explicit `.dispose()` method, and higher-level utilities like [`createResourceScope()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/createResourceScope) ensure all intermediate tensors allocated during preprocessing and inference are automatically reclaimed, even if execution throws.

### Universal Worklet & Multi-Threading Support[​](#universal-worklet--multi-threading-support "Direct link to Universal Worklet & Multi-Threading Support")

* **In v0.9 (Legacy)**: Worklet execution was restricted to a few ad-hoc methods (such as `generateFromFrame` on vision modules), while general model loading and inference were bound to their respective module implementations.
* **In v1.0 (New)**: Every native JSI function and core primitive carries the `"worklet";` directive by default. You can dispatch any operation — from model compilation via [`loadModel()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/loadModel) to inference and image processing — to background threads using [`wrapAsync()`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/functions/wrapAsync), or execute them synchronously within UI worklets and camera frame processors.

### Arbitrary Model Execution vs. Rigid Forward Callers[​](#arbitrary-model-execution-vs-rigid-forward-callers "Direct link to Arbitrary Model Execution vs. Rigid Forward Callers")

* **In v0.9 (Legacy)**: Running custom models was severely constrained. The native wrapper for user `.pte` files (`ExecutorchModule`) only exposed a single rigid `forward` method with no way to execute arbitrary exported methods, inspect method signatures, or manipulate model inputs and outputs as native tensors.
* **In v1.0 (New)**: The [`Model`](https://docs.swmansion.com/react-native-executorch/docs/api-reference/type-aliases/Model) primitive exposes the full native ExecuTorch runtime. You can inspect exported methods and delegate backends, execute any method by name, provide pre-allocated output buffers, and compose arbitrary multi-step model workflows directly in TypeScript.

### On-Demand Native Binaries vs. Monolithic Packaging[​](#on-demand-native-binaries-vs-monolithic-packaging "Direct link to On-Demand Native Binaries vs. Monolithic Packaging")

* **In v0.9**: All hardware backends and third-party binaries were bundled statically into the app binary, inflating application size regardless of which tasks were used.
* **In v1.0**: Native libraries and hardware backends are now downloaded on demand at install time and can be selectively filtered through the `react-native-executorch` block in your `package.json`. This optimization benefits all applications using the new API. See [Native Libraries](https://docs.swmansion.com/react-native-executorch/docs/core-and-advanced/native-libraries.md).

## Next Steps[​](#next-steps "Direct link to Next Steps")

* Check out the [Getting Started guide](https://docs.swmansion.com/react-native-executorch/docs/fundamentals/getting-started.md) for quick installation and setup.
* Explore the [Extensions documentation](https://docs.swmansion.com/react-native-executorch/docs/category/extensions.md) for ready-to-use task hooks and pipelines.
* Read [Models & Tensors](https://docs.swmansion.com/react-native-executorch/docs/core-and-advanced/models-and-tensors.md) if you are bringing custom `.pte` models into your project.
