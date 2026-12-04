import React, { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { llm, models, useLLMChatSession } from 'react-native-executorch';
import { Button } from '../../components/Button';
import { ModelStatus } from '../../components/ModelStatus';
import ScreenWrapper from '../../components/ScreenWrapper';
import { theme } from '../../theme';

const MODEL = models.llm.QWEN3_0_6B.XNNPACK_8DA4W;
const RECEIPT = {
  type: 'object',
  properties: {
    payment: { enum: ['cash', 'card'] },
    count: { type: 'integer', minimum: 1 },
  },
  required: ['payment', 'count'],
  additionalProperties: false,
} as const;

function checkReceipt(text: string): string {
  let receipt;
  try {
    receipt = JSON.parse(text);
  } catch {
    return 'The response ended without a complete JSON document.';
  }

  if (
    !receipt ||
    Object.keys(receipt).length !== 2 ||
    !RECEIPT.properties.payment.enum.some((method) => method === receipt.payment) ||
    !Number.isInteger(receipt.count) ||
    receipt.count < RECEIPT.properties.count.minimum
  ) {
    return 'The response does not match the receipt schema.';
  }
  return 'Valid receipt';
}

function ReceiptDemo() {
  const [loadStarted, setLoadStarted] = useState(false);
  const [input, setInput] = useState('I paid by card for three pens.');
  const [showSchema, setShowSchema] = useState(false);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState('');
  const [status, setStatus] = useState('');
  const compiled = useRef<Awaited<ReturnType<typeof llm.compileJsonSchemaConstraints>> | null>(
    null
  );
  const session = useLLMChatSession(MODEL, { preventLoad: !loadStarted });

  async function extract() {
    if (!session.sendMessage || !session.resource || !input.trim() || busy) return;
    setBusy(true);
    setOutput('');
    setStatus('');
    try {
      compiled.current ??= await llm.compileJsonSchemaConstraints(RECEIPT, session.resource);
      session.reset?.();
      const result = await session.sendMessage(
        `Extract the payment method (cash or card) and total item count from this receipt: ${input}`,
        (token) => setOutput((previous) => previous + token),
        { constraints: compiled.current.forGeneration(), enableThinking: false, maxNewTokens: 128 }
      );
      const text = result.messages.at(-1)?.content;
      if (typeof text === 'string') {
        setOutput(text);
        setStatus(checkReceipt(text));
      } else {
        setStatus('No receipt text was returned.');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Extract a receipt</Text>
      <Text>Qwen3 0.6B · XNNPACK</Text>
      {!loadStarted ? (
        <Button title="Load model" onPress={() => setLoadStarted(true)} />
      ) : (
        <ModelStatus
          isReady={session.isReady}
          downloadProgress={session.downloadProgress}
          error={session.error?.message}
        />
      )}
      <TextInput
        accessibilityLabel="Receipt text"
        style={styles.input}
        multiline
        value={input}
        onChangeText={setInput}
        editable={!busy}
      />
      <Button
        title={showSchema ? 'Hide JSON schema' : 'Show JSON schema'}
        variant="secondary"
        onPress={() => setShowSchema(!showSchema)}
      />
      {showSchema && (
        <Text selectable style={styles.code}>
          {JSON.stringify(RECEIPT, null, 2)}
        </Text>
      )}
      <Button
        title="Extract receipt"
        onPress={extract}
        disabled={!session.isReady || !input.trim()}
        loading={busy}
      />
      {output.length > 0 && (
        <Text selectable style={styles.code}>
          {output}
        </Text>
      )}
      {!!status && <Text accessibilityLiveRegion="polite">{status}</Text>}
    </ScrollView>
  );
}

export default function StructuredOutputScreen() {
  return (
    <ScreenWrapper>
      <ReceiptDemo />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  content: { padding: theme.spacing.large, gap: theme.spacing.medium },
  heading: theme.typography.title,
  input: {
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.small,
    minHeight: 64,
    color: theme.colors.textSecondary,
    backgroundColor: theme.colors.cardBackground,
  },
  code: {
    padding: 12,
    borderRadius: theme.radius.small,
    backgroundColor: theme.colors.strongPrimary,
    color: theme.colors.textPrimary,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
});
