import { useRef, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useImage } from '@shopify/react-native-skia';
import { decodeAudioData } from 'react-native-audio-api';
import { models, useGemmaEmbedder } from 'react-native-executorch';

import { Button } from '../../components/Button';
import { ModelStatus } from '../../components/ModelStatus';
import ScreenWrapper from '../../components/ScreenWrapper';
import { commonStyles, theme } from '../../theme';
import { skImageToBuffer } from '../../utils';

const SAMPLE_IMAGE =
  'https://huggingface.co/datasets/huggingface/documentation-images/resolve/38373b030ec8f7ed437e1bb829115c8e86990c8d/pipeline-cat-chonk.jpeg';
const SAMPLE_AUDIO =
  'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/542437c29cc5273cfd29e25c77696f2b349badd7/jfk.wav';
const AUDIO_SAMPLE_RATE = 16000;
const MAX_AUDIO_SAMPLES = 179360;
const QUERIES = [
  'A cat taking a nap',
  'Ask what you can do for your country',
  'How to keep basil fresh',
];

const COLLECTION = [
  { title: 'Photo', kind: 'image' },
  { title: 'Audio clip', kind: 'audio' },
  {
    title: 'Kitchen note',
    kind: 'note',
    text: 'Keep basil stems in a glass of water at room temperature to stop the leaves from wilting.',
  },
  {
    title: 'Account help',
    kind: 'note',
    text: 'To reset your password, open Settings and choose Security.',
  },
  {
    title: 'Travel note',
    kind: 'note',
    text: 'The best view of the Eiffel Tower is from the Trocadéro gardens across the Seine.',
  },
] as const;

type Entry = (typeof COLLECTION)[number];
type IndexedEntry = { entry: Entry; embedding: Float32Array };
type Match = { entry: Entry; score: number };

function similarity(query: Float32Array, candidate: Float32Array) {
  // The model returns unit vectors, so their dot product is cosine similarity.
  let score = 0;
  for (const [index, value] of query.entries()) {
    score += value * candidate[index]!;
  }
  return score;
}

function GemmaSearchContent() {
  const { bottom } = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'indexing' | 'searching' | null>(null);
  const [indexMs, setIndexMs] = useState<number | null>(null);
  const [result, setResult] = useState<{ query: string; matches: Match[]; latency: number } | null>(
    null
  );
  const index = useRef<IndexedEntry[] | null>(null);
  const searchInFlight = useRef(false);
  const image = useImage(SAMPLE_IMAGE, (reason) => setError(reason.message));
  const {
    embed,
    isReady,
    downloadProgress,
    error: modelError,
  } = useGemmaEmbedder(models.gemmaEmbeddings.EMBEDDINGGEMMA_2.DEFAULT);

  const showError = (reason: unknown) =>
    setError(reason instanceof Error ? reason.message : String(reason));
  const ready = Boolean(embed && image);

  const search = async (input: string) => {
    const text = input.trim();
    if (!text || !embed || !image || searchInFlight.current) return;

    searchInFlight.current = true;
    setQuery(text);
    setError(null);
    setStatus(index.current ? 'searching' : 'indexing');
    try {
      if (!index.current) {
        const started = Date.now();
        const entries: IndexedEntry[] = [];
        for (const entry of COLLECTION) {
          let embedding: Float32Array;
          switch (entry.kind) {
            case 'image':
              embedding = await embed([{ kind: 'image', image: skImageToBuffer(image) }]);
              break;
            case 'audio': {
              const audio = await decodeAudioData(SAMPLE_AUDIO, AUDIO_SAMPLE_RATE);
              const samples = audio.getChannelData(0).subarray(0, MAX_AUDIO_SAMPLES);
              embedding = await embed([{ kind: 'audio', samples }]);
              break;
            }
            case 'note':
              embedding = await embed(`title: ${entry.title} | text: ${entry.text}`);
              break;
          }
          entries.push({ entry, embedding });
        }
        index.current = entries;
        setIndexMs(Date.now() - started);
      }

      setStatus('searching');
      const started = Date.now();
      const vector = await embed(`task: search result | query: ${text}`);
      const matches = index.current
        .map(({ entry, embedding }) => ({ entry, score: similarity(vector, embedding) }))
        .sort((a, b) => b.score - a.score);
      setResult({ query: text, matches, latency: Date.now() - started });
    } catch (reason) {
      showError(reason);
    } finally {
      searchInFlight.current = false;
      setStatus(null);
    }
  };

  const rows = result?.matches ?? COLLECTION.map((entry) => ({ entry, score: null }));

  return (
    <ScrollView
      style={commonStyles.container}
      contentContainerStyle={[commonStyles.contentContainer, { paddingBottom: bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={commonStyles.description}>
        Search this collection of notes, a photo, and an audio clip with the same model.
      </Text>
      <ModelStatus
        isReady={isReady}
        downloadProgress={downloadProgress}
        error={modelError?.message ?? error}
        modelTypeLabel="EmbeddingGemma 2"
      />
      <TextInput
        style={styles.input}
        accessibilityLabel="Search collection"
        placeholder="Search collection"
        placeholderTextColor={theme.colors.textPlaceholder}
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => void search(query)}
        editable={!status}
        returnKeyType="search"
      />
      <View style={commonStyles.buttonRow}>
        <Button
          title="Search"
          onPress={() => void search(query)}
          disabled={!ready || !query.trim()}
          loading={Boolean(status)}
        />
      </View>
      <View style={styles.suggestions}>
        {QUERIES.map((sample) => (
          <Button
            key={sample}
            style={styles.suggestion}
            title={sample}
            onPress={() => void search(sample)}
            disabled={!ready || Boolean(status)}
            variant="secondary"
          />
        ))}
      </View>
      {status ? (
        <Text style={styles.detail}>
          {status === 'indexing' ? 'Indexing the collection…' : 'Searching…'}
        </Text>
      ) : null}
      <View style={styles.collection}>
        <Text style={styles.heading}>
          {result ? `Results for “${result.query}”` : `Collection (${COLLECTION.length})`}
        </Text>
        {result ? (
          <Text style={styles.detail}>
            Indexed in {indexMs} ms · Search in {result.latency} ms
          </Text>
        ) : null}
        {rows.map(({ entry, score }) => (
          <View key={entry.title} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.heading}>{entry.title}</Text>
              {score !== null ? (
                <Text style={styles.detail}>{score.toFixed(3)} similarity</Text>
              ) : null}
            </View>
            {entry.kind === 'image' ? (
              <Image
                accessibilityLabel="Collection photo"
                source={{ uri: SAMPLE_IMAGE }}
                style={styles.photo}
              />
            ) : null}
            {entry.kind === 'audio' ? (
              <Text
                accessibilityRole="link"
                style={styles.link}
                onPress={() => void Linking.openURL(SAMPLE_AUDIO).catch(showError)}
              >
                Listen to the clip
              </Text>
            ) : null}
            {entry.kind === 'note' ? <Text style={theme.typography.body}>{entry.text}</Text> : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export default function GemmaSearchScreen() {
  return (
    <ScreenWrapper>
      <GemmaSearchContent />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: theme.colors.lightBorder,
    borderRadius: theme.radius.small,
    backgroundColor: theme.colors.cardBackground,
    padding: theme.spacing.medium,
    marginBottom: theme.spacing.small,
  },
  suggestions: { width: '100%', gap: theme.spacing.small, marginBottom: theme.spacing.large },
  suggestion: { flex: 0 },
  collection: { width: '100%', gap: theme.spacing.small },
  card: {
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.radius.medium,
    gap: theme.spacing.small,
    padding: theme.spacing.medium,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  heading: { color: theme.colors.strongPrimary, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  detail: { color: theme.colors.textMuted },
  photo: { width: '100%', height: 128, borderRadius: theme.radius.small },
  link: { color: theme.colors.accent, textDecorationLine: 'underline' },
});
