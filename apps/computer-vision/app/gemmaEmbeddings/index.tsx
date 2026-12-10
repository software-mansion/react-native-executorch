import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useImage } from '@shopify/react-native-skia';
import { decodeAudioData } from 'react-native-audio-api';
import { models, useGemmaEmbedder, type GemmaEmbeddingPart } from 'react-native-executorch';

import { Button } from '../../components/Button';
import { ImageViewport } from '../../components/ImageViewport';
import { LatencyIndicator } from '../../components/LatencyIndicator';
import { ModelStatus } from '../../components/ModelStatus';
import ScreenWrapper from '../../components/ScreenWrapper';
import { commonStyles, theme } from '../../theme';
import { getImage, skImageToBuffer } from '../../utils';

const SAMPLE_IMAGE =
  'https://huggingface.co/datasets/huggingface/documentation-images/resolve/38373b030ec8f7ed437e1bb829115c8e86990c8d/pipeline-cat-chonk.jpeg';
const SAMPLE_AUDIO =
  'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/542437c29cc5273cfd29e25c77696f2b349badd7/jfk.wav';
const AUDIO_SAMPLE_RATE = 16000;
const MAX_AUDIO_SAMPLES = 179360;

function GemmaEmbeddingsContent() {
  const { bottom } = useSafeAreaInsets();
  const [text, setText] = useState('A cat curled up asleep on a chair.');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [embedding, setEmbedding] = useState<Float32Array | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [isEmbedding, setIsEmbedding] = useState(false);
  const image = useImage(imageUri, (err) => setError(err.message));
  const {
    embed,
    isReady,
    downloadProgress,
    error: modelError,
  } = useGemmaEmbedder(models.gemmaEmbeddings.EMBEDDINGGEMMA_2.DEFAULT);

  const showError = (reason: unknown) =>
    setError(reason instanceof Error ? reason.message : String(reason));

  const pickImage = async () => {
    if (isEmbedding) return;
    try {
      const uri = await getImage(false);
      if (uri) {
        setError(null);
        setImageUri(uri);
      }
    } catch (reason) {
      showError(reason);
    }
  };

  const useSample = () => {
    setError(null);
    setImageUri(SAMPLE_IMAGE);
    setAudioUrl(SAMPLE_AUDIO);
  };

  const run = async () => {
    if (!isReady || !embed || isEmbedding || (imageUri && !image)) return;

    setIsEmbedding(true);
    setError(null);
    setEmbedding(null);
    setLatency(null);
    try {
      const parts: GemmaEmbeddingPart[] = [];
      if (text.trim()) parts.push({ kind: 'text', text });
      if (image) parts.push({ kind: 'image', image: skImageToBuffer(image) });

      if (audioUrl.trim()) {
        const audio = await decodeAudioData(audioUrl.trim(), AUDIO_SAMPLE_RATE);
        const firstChannel = audio.getChannelData(0);
        parts.push({ kind: 'audio', samples: firstChannel.subarray(0, MAX_AUDIO_SAMPLES) });
      }

      if (!parts.length) return;
      const started = Date.now();
      const vector = await embed(parts);
      setLatency(Date.now() - started);
      setEmbedding(vector);
    } catch (reason) {
      showError(reason);
    } finally {
      setIsEmbedding(false);
    }
  };

  const hasInput = Boolean(text.trim() || image || audioUrl.trim());

  return (
    <ScrollView
      style={commonStyles.container}
      contentContainerStyle={[commonStyles.contentContainer, { paddingBottom: bottom + 24 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={commonStyles.description}>
        Embed text, a photo, and audio together in one 768-dimensional vector.
      </Text>
      <ModelStatus
        isReady={isReady}
        downloadProgress={downloadProgress}
        error={modelError ? String(modelError) : error}
        modelTypeLabel="EmbeddingGemma 2"
      />
      <Text style={styles.label}>Text</Text>
      <TextInput
        style={styles.input}
        accessibilityLabel="Text"
        value={text}
        editable={!isEmbedding}
        onChangeText={setText}
        multiline
      />
      <ImageViewport skiaImage={image} onPressPlaceholder={pickImage} />
      <View style={commonStyles.buttonRow}>
        <Button title="Pick image" onPress={pickImage} disabled={isEmbedding} variant="secondary" />
        {imageUri ? (
          <Button
            title="Remove image"
            onPress={() => setImageUri(null)}
            disabled={isEmbedding}
            variant="secondary"
          />
        ) : null}
      </View>
      <Text style={styles.label}>Audio URL (optional)</Text>
      <TextInput
        style={styles.input}
        accessibilityLabel="Audio URL"
        placeholder="https://…"
        placeholderTextColor={theme.colors.textPlaceholder}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        value={audioUrl}
        editable={!isEmbedding}
        onChangeText={setAudioUrl}
      />
      <Text style={styles.hint}>Uses the first 11.2 seconds of audio.</Text>
      <View style={commonStyles.buttonRow}>
        <Button
          title="Use sample media"
          onPress={useSample}
          disabled={isEmbedding}
          variant="secondary"
        />
        <Button
          title="Embed"
          onPress={run}
          disabled={!isReady || !hasInput || Boolean(imageUri && !image)}
          loading={isEmbedding}
        />
      </View>
      <LatencyIndicator latency={latency} />
      {embedding ? (
        <View style={styles.result}>
          <Text style={styles.label}>Embedding ({embedding.length} dimensions)</Text>
          <Text selectable>
            [{Array.from(embedding.subarray(0, 8), (value) => value.toFixed(4)).join(', ')}, …]
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

export default function GemmaEmbeddingsScreen() {
  return (
    <ScreenWrapper>
      <GemmaEmbeddingsContent />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  label: {
    alignSelf: 'flex-start',
    color: theme.colors.strongPrimary,
    fontWeight: '600',
    marginBottom: theme.spacing.small,
  },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: theme.colors.lightBorder,
    borderRadius: theme.radius.small,
    backgroundColor: theme.colors.cardBackground,
    padding: theme.spacing.medium,
    marginBottom: theme.spacing.small,
  },
  hint: {
    alignSelf: 'flex-start',
    color: theme.colors.textMuted,
    marginBottom: theme.spacing.medium,
  },
  result: {
    width: '100%',
    padding: theme.spacing.medium,
    borderRadius: theme.radius.medium,
    backgroundColor: theme.colors.cardBackground,
  },
});
