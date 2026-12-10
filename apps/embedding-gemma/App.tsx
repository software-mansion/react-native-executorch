import { useEffect, useRef, useState } from 'react';
import { useKeepAwake } from 'expo-keep-awake';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import RNBlobUtil from 'react-native-blob-util';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { setTelemetryEnabled } from 'react-native-executorch';

import { DEFAULT_PROMPT, getFixtureDirectory, runExample } from './benchmark';

const { fs } = RNBlobUtil;

export default function App() {
  useKeepAwake();
  const [directory, setDirectory] = useState('');
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [report, setReport] = useState<Awaited<ReturnType<typeof runExample>>>();
  const running = useRef(false);

  const run = async (path: string, text: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setReport(undefined);
    try {
      setTelemetryEnabled(false);
      const result = await runExample(path, text, setStatus);
      await fs.writeFile(`${path}/results.json`, JSON.stringify(result, null, 2), 'utf8');
      console.info('EMBEDDING_GEMMA_RESULT', JSON.stringify(result));
      setReport(result);
      setStatus('Saved results.json');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn('EMBEDDING_GEMMA_ERROR', message);
      setStatus(message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    getFixtureDirectory()
      .then(async (path) => {
        if (!(await fs.exists(path))) await fs.mkdir(path);
        setDirectory(path);
        const marker = `${path}/run-benchmark`;
        if (await fs.exists(marker)) {
          await fs.unlink(marker);
          await run(path, DEFAULT_PROMPT);
        }
      })
      .catch((error: unknown) => setStatus(String(error)));
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>EmbeddingGemma 2</Text>
          <Text style={styles.secondary}>
            Place the fused model, tokenizer, and media fixtures in the app’s embedding-gemma
            folder.
          </Text>
          <Text style={styles.label}>Text prompt</Text>
          <TextInput
            accessibilityLabel="Text prompt"
            style={styles.input}
            multiline
            value={prompt}
            editable={!busy}
            onChangeText={setPrompt}
          />
          <Pressable
            accessibilityRole="button"
            style={[styles.button, (busy || !directory) && styles.disabled]}
            disabled={busy || !directory}
            onPress={() => run(directory, prompt)}
          >
            <Text style={styles.buttonText}>{busy ? 'Running…' : 'Run benchmark'}</Text>
          </Pressable>
          {status ? (
            <Text accessibilityLiveRegion="polite" style={styles.secondary}>
              {status}
            </Text>
          ) : null}
          {report ? (
            <View style={styles.results}>
              <Text style={styles.label}>
                Load {report.loadMs.toFixed(1)} ms · Peak {report.peakMb.toFixed(1)} MiB
              </Text>
              {Object.entries(report.cases).map(([name, result]) => (
                <View key={name} style={styles.case}>
                  <Text style={styles.label}>{name}</Text>
                  <Text style={styles.secondary}>
                    {result.latencyMs.median.toFixed(1)} ms median · {result.execPercent.toFixed(1)}
                    % ExecuTorch
                  </Text>
                  <Text style={styles.secondary}>
                    {result.memory.peakMb.toFixed(1)} MiB sampled peak
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7fb' },
  content: { padding: 24, gap: 16 },
  title: { color: '#182038', fontSize: 32, fontWeight: '700' },
  label: { color: '#182038', fontSize: 16, fontWeight: '600' },
  secondary: { color: '#425068', fontSize: 15, lineHeight: 22 },
  input: {
    backgroundColor: '#fff',
    borderColor: '#cbd3df',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    color: '#182038',
  },
  button: { backgroundColor: '#2555bd', borderRadius: 10, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  results: { gap: 12 },
  case: { borderRadius: 10, backgroundColor: '#fff', padding: 14, gap: 4 },
});
