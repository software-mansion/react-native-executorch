/**
 * Multi-turn LLM chat session with history management, tool calling, and KV
 * cache prefilling.
 */

import { scheduleOnRN, type WorkletRuntime } from 'react-native-worklets';
import RNBlobUtil from 'react-native-blob-util';

import { wrapAsync } from '../../../core/runtime';
import type { ModelSource } from '../../../core/model';
import { RnExecuTorchError } from '../../../core/error';
import { createResourceScope } from '../../../core/lifetime';
import {
  createLLMRunner,
  type LLMRunner,
  type LLMKVCacheState,
  type LLMGenerationConfig,
  type LLMGenerationStats,
  type Modality,
  type Prompt,
} from '../llmRunner';
import { parseTokenizerConfig } from '../utils/tokenizerConfig';
import {
  createChatPreprocessor,
  type ChatMessageContent,
  type ChatMessage,
  type LLMMediaPreprocessorConfig,
} from '../utils/chatPreprocessor';
import type { ToolDefinition, ToolParser } from '../utils/toolCalling';

/**
 * Model configuration required to instantiate an LLM chat session.
 * @category LLM / Types
 */
export type LLMModel = {
  /** Local/remote program path, program with data paths, or callback readers. */
  readonly modelPath: ModelSource;
  /** Local path or remote URL of the `tokenizer.json` file. */
  readonly tokenizerPath: string;
  /** Local path or remote URL of the `tokenizer_config.json` file. */
  readonly tokenizerConfigPath: string;
  /** Supported input non-text modalities (e.g. `['image']`). */
  readonly modalities?: readonly Modality[];
  /** Media preprocessor configuration. */
  readonly preprocessorConfig?: LLMMediaPreprocessorConfig;
};

/**
 * Configuration options for tool calling in an LLM chat session.
 * @category LLM / Types
 */
export type LLMToolOpts = {
  /** Tool definitions available to the model. */
  readonly tools: readonly ToolDefinition[];
  /** Parser function to extract tool calls from generated output. */
  readonly parseToolCalls: ToolParser;
  /** Maximum consecutive tool execution turns to prevent runaway loops. Defaults to `5`. */
  readonly maxToolTurns?: number;
};

/**
 * Options for configuring an LLM chat session.
 * @category LLM / Types
 */
export type LLMChatSessionOptions = {
  /** Default generation configuration options. */
  readonly generationConfig?: LLMGenerationConfig;
  /** Initial conversation history to prefill into the model KV cache. */
  readonly initialMessages?: readonly ChatMessage[];
  /** Optional regex pattern used to stop generation early when matched. */
  readonly stopRegex?: RegExp;
  /** Tool calling configuration options. */
  readonly toolOpts?: LLMToolOpts;
  /**
   * When true, keeps the full history and re-prefills it on every turn.
   * Defaults to `false`.
   */
  readonly resetOnTurn?: boolean;
};

/**
 * Result returned by an LLM chat turn.
 * @category LLM / Types
 */
export type LLMChatTurnResult = {
  /** The messages added to history during this chat turn. */
  readonly messages: readonly ChatMessage[];
  /** Generation performance statistics for each generation step in this turn. */
  readonly stats: readonly LLMGenerationStats[];
  /**
   * Reason why the chat turn completed.
   * - `stop`: The model completed its answer naturally without further tool calls.
   * - `cancelled`: The session was stopped and the current turn was discarded.
   * - `maxToolTurns`: The turn was terminated because it reached `maxToolTurns`.
   */
  readonly finishReason: 'stop' | 'cancelled' | 'maxToolTurns';
};

/**
 * Handle to an active LLM chat session.
 * @category LLM / Types
 */
export type LLMChatSession = {
  /**
   * Stops active generation and discards the current turn after its tool calls finish.
   */
  stop(): void;

  /**
   * Restores the initial messages and rewinds the KV cache position to zero.
   * The next turn re-prefills those messages using the loaded model.
   * @throws {RnExecuTorchError} With code `RESOURCE_BUSY` if a turn is in progress.
   */
  reset(): void;

  /**
   * Disposes native model weights, KV cache, and tokenizer runtime resources.
   */
  dispose(): void;

  /**
   * Returns a snapshot of the current message history in the session.
   */
  getHistory(): readonly ChatMessage[];

  /**
   * Returns current KV cache occupancy and total capacity statistics for the session runner.
   */
  getKVCacheState(): LLMKVCacheState;

  /**
   * Sends a user message or chat turn to the model and generates a response.
   * @param message Message string or interleaved media payload array.
   * @param onToken Callback fired on the RN thread for each decoded token.
   * @param genConfig Generation options overriding session defaults.
   * @returns A promise resolving to the generated messages and turn stats.
   * @throws {RnExecuTorchError} With code `INVALID_ARGUMENT` if the message is
   * malformed, `INVALID_STATE` if the chat template is non-monotonic, or
   * `RESOURCE_BUSY` if another turn is in progress.
   */
  sendMessage(
    message: ChatMessageContent,
    onToken?: (token: string) => void,
    genConfig?: LLMGenerationConfig
  ): Promise<LLMChatTurnResult>;
};

function generateChatTurnWorklet(
  runner: LLMRunner,
  prompt: Prompt,
  options: {
    readonly genConfig: LLMGenerationConfig;
    readonly stopTokens: readonly string[];
    readonly stopRegex?: RegExp;
    readonly onToken?: (token: string) => void;
  }
): { readonly response: string; readonly stats: LLMGenerationStats } {
  'worklet';
  const { genConfig, stopTokens, stopRegex, onToken } = options;

  let response = '';

  const callback = (token: string) => {
    if (stopTokens.includes(token)) return;
    response += token;

    if (onToken) scheduleOnRN(onToken, token);
    if (stopRegex?.test(response)) runner.stop();
  };

  const stats = runner.generate(prompt, genConfig, callback);

  return { response, stats };
}

const DEFAULT_MAX_TURNS = 5;

/**
 * Instantiates an LLM chat session using background thread execution.
 * @category LLM / Tasks
 * @param config Model configuration containing model, tokenizer, and tokenizer config paths.
 * @param options Custom generation, tool calling, and state options.
 * @param runtime The worklet runtime thread to run native generation on.
 * @returns A promise resolving to the instantiated {@link LLMChatSession} session.
 */
export async function createLLMChatSession(
  config: LLMModel,
  options: LLMChatSessionOptions = {},
  runtime?: WorkletRuntime
): Promise<LLMChatSession> {
  const scope = createResourceScope();
  const dispose = scope.dispose;

  try {
    const {
      generationConfig: defaultGenerationConfig,
      initialMessages = [],
      stopRegex,
      toolOpts,
      resetOnTurn = false,
    } = options;

    const { modelPath, tokenizerPath, tokenizerConfigPath, modalities, preprocessorConfig } =
      config;
    const { tools, parseToolCalls, maxToolTurns = DEFAULT_MAX_TURNS } = toolOpts ?? {};

    // Read and parse tokenizer_config.json
    const tokenizerConfigStr = await RNBlobUtil.fs.readFile(tokenizerConfigPath, 'utf8');
    const tokenizerConfig = parseTokenizerConfig(JSON.parse(tokenizerConfigStr));
    const { chatTemplate, bosToken, eosToken, stopTokens } = tokenizerConfig;

    // Prepare chat preprocessor
    const chatPreprocessorConfig = {
      chatTemplate,
      bosToken,
      eosToken,
      modalities,
      preprocessorConfig,
      tools,
    };
    const chatPreprocessor = scope.track(createChatPreprocessor(chatPreprocessorConfig));

    // Prepare runner
    // prettier-ignore
    const runner = scope.track(await createLLMRunner(modelPath, tokenizerPath, modalities, runtime));
    const prefill = wrapAsync(runner.prefill, runtime);

    const history: ChatMessage[] = [];

    // Tracks the number of messages in `history` whose tokens and closing
    // delimiters have been permanently prefilled and committed into the runner's KV cache.
    let committed = 0;

    let isCancelled = false;
    let isGenerating = false;

    // Prefill initial messages if provided
    if (initialMessages.length > 0) {
      history.push(...initialMessages);
      const prefillOptions = {
        addGenPrompt: false,
        enableThinking: defaultGenerationConfig?.enableThinking,
      };
      const prompt = chatPreprocessor.process(history, history.length, prefillOptions);
      await prefill(prompt, defaultGenerationConfig);
      chatPreprocessor.clear();
      committed = history.length;
    }

    const initialMessageCount = history.length;
    const reset = () => {
      if (isGenerating) {
        throw RnExecuTorchError('RESOURCE_BUSY', 'reset: A turn is already in progress.');
      }
      runner.reset();
      history.length = initialMessageCount;
      committed = 0;
    };

    const stop = () => {
      if (!isGenerating) return;
      isCancelled = true;
      runner.stop();
    };

    const generateChatTurn = wrapAsync(generateChatTurnWorklet, runtime);

    const sendMessage = async (
      message: ChatMessageContent,
      onToken?: (token: string) => void,
      genConfig?: LLMGenerationConfig
    ): Promise<LLMChatTurnResult> => {
      if (isGenerating) {
        throw RnExecuTorchError('RESOURCE_BUSY', 'sendMessage: A turn is already in progress.');
      }

      // Drop fields passed as `undefined` so they keep the session default.
      const turnOverrides = Object.fromEntries(
        Object.entries(genConfig ?? {}).filter(([, value]) => value !== undefined)
      );
      const turnGenConfig: LLMGenerationConfig = { ...defaultGenerationConfig, ...turnOverrides };
      const prefillOptions = { enableThinking: turnGenConfig.enableThinking, addGenPrompt: false };
      const renderOptions = { ...prefillOptions, addGenPrompt: true };
      const generationOpts = { genConfig: turnGenConfig, stopTokens, stopRegex, onToken };

      const initialCommitted = committed;
      const initialPos = runner.getKVCacheState().pos;

      const turnStartIdx = history.length;
      const generationStatsList: LLMGenerationStats[] = [];

      // Discard the turn, release preprocessor resources, and clear cancellation.
      // With resetOnTurn, rewind to zero because the previous cache was cleared.
      const rollback = () => {
        history.length = turnStartIdx;
        committed = initialCommitted;
        runner.reset(resetOnTurn ? 0 : initialPos);
        chatPreprocessor.clear();
        isCancelled = false;
      };

      isGenerating = true;
      try {
        history.push({ role: 'user', content: message });

        if (resetOnTurn) {
          runner.reset();
          committed = 0;
        }

        // Prefill newly committed messages up to current user message without generation prompt
        const toCommit = history.length - committed;
        const userPrompt = chatPreprocessor.process(history, toCommit, prefillOptions);
        const prefillStats = await prefill(userPrompt, turnGenConfig);
        chatPreprocessor.clear();

        if (isCancelled) {
          rollback();
          return { messages: [], stats: [], finishReason: 'cancelled' };
        }

        // Record exact position at the end of the user message (before assistant generation header)
        const posAtEndOfUser = runner.getKVCacheState().pos;
        committed = history.length;

        let finishReason: 'stop' | 'maxToolTurns' = 'maxToolTurns';

        for (let currentTurn = 0; currentTurn < maxToolTurns; ++currentTurn) {
          if (isCancelled) {
            rollback();
            return { messages: [], stats: generationStatsList, finishReason: 'cancelled' };
          }

          const uncommitted = history.length - committed;
          const prompt = chatPreprocessor.process(history, uncommitted, renderOptions);

          const { response, stats } = await generateChatTurn(runner, prompt, generationOpts);
          const cumPrefillStats = currentTurn === 0 ? prefillStats : stats.prefill;
          chatPreprocessor.clear();
          generationStatsList.push({ ...stats, prefill: cumPrefillStats });

          // Always rewind KV cache back to posAtEndOfUser so next turn prefills
          // cleanly formatted message with tool outputs
          runner.reset(posAtEndOfUser);

          // Check for tool calls
          const parsedTools = parseToolCalls?.(response);

          if (!parsedTools || parsedTools.toolCalls.length === 0) {
            history.push({ role: 'assistant', content: response });
            finishReason = 'stop';
            break;
          }

          // Execute tool calls
          history.push({
            role: 'assistant',
            content: parsedTools.textContent,
            toolCalls: parsedTools.toolCalls,
          });

          for (const toolCall of parsedTools.toolCalls) {
            const tool = tools?.find((t) => t.function.name === toolCall.function.name);

            let toolContent: ChatMessageContent;
            if (!tool) {
              toolContent = `Error: Tool '${toolCall.function.name}' is not recognized or not available.`;
            } else {
              try {
                toolContent = await tool.execute(toolCall.function.arguments);
              } catch (err) {
                toolContent = `Error executing tool ${toolCall.function.name}: ${String(err)}`;
              }
            }

            history.push({
              role: 'tool',
              toolCallId: toolCall.id,
              name: toolCall.function.name,
              content: toolContent,
            });
          }
        }

        // Prefill all uncommitted assistant & tool messages so KV cache contains
        // full closed conversation
        const uncommitted = history.length - committed;
        if (uncommitted > 0) {
          const prompt = chatPreprocessor.process(history, uncommitted, prefillOptions);
          await prefill(prompt, turnGenConfig);
          chatPreprocessor.clear();
          committed = history.length;
        }

        if (isCancelled) {
          rollback();
          return { messages: [], stats: generationStatsList, finishReason: 'cancelled' };
        }

        return { messages: history.slice(turnStartIdx), stats: generationStatsList, finishReason };
      } catch (err) {
        // Restore session state before propagating the failure.
        rollback();
        throw err;
      } finally {
        isGenerating = false;
      }
    };

    return {
      stop,
      reset,
      dispose,
      sendMessage,
      getHistory: () => [...history],
      getKVCacheState: () => runner.getKVCacheState(),
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
