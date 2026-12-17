/**
 * Type-level checks of `useSpeechToText`. Jest strips types, so this file is
 * compiled by `yarn typecheck` and never run.
 */
import type { Qwen3AsrSttModel } from '../../src/extensions/speech/tasks/qwen3AsrSpeechToText';
import type { WhisperSttModel } from '../../src/extensions/speech/tasks/whisperSpeechToText';
import { useSpeechToText } from '../../src/hooks/useSpeechToText';

/**
 * A model picked at runtime between Whisper and Qwen3-ASR takes every language
 * those two share. Russian is one, and not a Cohere Transcribe language: a
 * third pipeline must not narrow what these callers can pass.
 * @param config The picked model.
 * @returns The pending transcript.
 */
export const usePickedBetweenWhisperAndQwen3 = (config: WhisperSttModel | Qwen3AsrSttModel) =>
  useSpeechToText(config).transcribe?.(new Float32Array(16000), { language: 'ru' });
