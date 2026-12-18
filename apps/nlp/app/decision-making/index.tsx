import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useImage } from '@shopify/react-native-skia';
import { decodeAudioData } from 'react-native-audio-api';
import { models, useDecisionMaker, type DecisionInput } from 'react-native-executorch';

import { Button } from '../../components/Button';
import { ModelStatus } from '../../components/ModelStatus';
import ScreenWrapper from '../../components/ScreenWrapper';
import { AUDIO_SAMPLE_RATE, SAMPLE_AUDIO, SAMPLE_IMAGE } from '../../constants/media';
import { commonStyles, theme } from '../../theme';
import { skImageToBuffer } from '../../utils';

const SAMPLES = {
  Text: {
    instructions: 'Which setting should change?',
    choices: {
      brightness: 'Change screen brightness',
      volume: 'Change audio volume',
      other: 'Neither setting applies',
    },
  },
  Photo: {
    instructions: 'Which animal is in the photo?',
    choices: { cat: '', dog: '', other: 'Any other animal' },
  },
  Audio: {
    instructions: 'What do you hear in the recording?',
    choices: { speech: '', music: '', silence: '' },
  },
};

type Sample = keyof typeof SAMPLES;

function DecisionMakingContent() {
  const [sample, setSample] = useState<Sample>('Text');
  const [command, setCommand] = useState('Make the screen a bit dimmer');
  const [result, setResult] = useState<{
    label: string;
    probabilities: Readonly<Record<string, number>>;
    ms: number;
  }>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();

  const {
    decide,
    isReady,
    downloadProgress,
    error: modelError,
  } = useDecisionMaker(models.decisionMaking.D1_OMNI_600M.DEFAULT);
  const image = useImage(sample === 'Photo' ? SAMPLE_IMAGE : null, (reason) =>
    setError(reason.message)
  );

  async function run() {
    if (!decide || running) return;

    setRunning(true);
    setError(undefined);
    setResult(undefined);

    try {
      let input: DecisionInput;

      switch (sample) {
        case 'Text':
          input = { type: 'choice', ...SAMPLES.Text, state: command.trim() };
          break;
        case 'Photo':
          if (!image) return;
          input = { type: 'choice', ...SAMPLES.Photo, image: skImageToBuffer(image) };
          break;
        case 'Audio': {
          const clip = await decodeAudioData(SAMPLE_AUDIO, AUDIO_SAMPLE_RATE);
          input = { type: 'choice', ...SAMPLES.Audio, audio: clip.getChannelData(0) };
          break;
        }
      }

      const start = performance.now();
      const { label, probabilities } = await decide(input);
      setResult({ label, probabilities, ms: Math.round(performance.now() - start) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRunning(false);
    }
  }

  return (
    <ScrollView
      style={commonStyles.container}
      contentContainerStyle={commonStyles.contentContainer}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={commonStyles.title}>D1 Omni 600M</Text>
      <View style={commonStyles.buttonRow}>
        {(['Text', 'Photo', 'Audio'] as const).map((name) => (
          <Button
            key={name}
            title={name}
            variant={sample === name ? 'primary' : 'secondary'}
            disabled={running}
            onPress={() => {
              setSample(name);
              setResult(undefined);
              setError(undefined);
            }}
          />
        ))}
      </View>
      <Text style={commonStyles.description}>{SAMPLES[sample].instructions}</Text>
      {sample === 'Text' && (
        <TextInput
          style={styles.input}
          accessibilityLabel="Command"
          value={command}
          placeholder="Enter a command"
          editable={!running}
          onChangeText={(text) => {
            setCommand(text);
            setResult(undefined);
          }}
        />
      )}
      {sample === 'Photo' && (
        <Image source={{ uri: SAMPLE_IMAGE }} style={styles.photo} resizeMode="contain" />
      )}
      {sample === 'Audio' && (
        <Text style={commonStyles.description}>
          Sample clip from John F. Kennedy’s inaugural address
        </Text>
      )}
      <ModelStatus
        isReady={isReady}
        downloadProgress={downloadProgress}
        error={modelError?.message ?? error}
        modelTypeLabel="D1 Omni 600M"
      />
      <View style={commonStyles.buttonRow}>
        <Button
          title="Decide"
          onPress={run}
          loading={running}
          disabled={
            !isReady || (sample === 'Text' && !command.trim()) || (sample === 'Photo' && !image)
          }
        />
      </View>
      {result && (
        <View style={styles.result}>
          <Text style={commonStyles.title}>
            {result.label} · {result.ms} ms
          </Text>
          {Object.entries(result.probabilities).map(([label, probability]) => (
            <Text key={label} style={theme.typography.body}>
              {label} {(probability * 100).toFixed(1)}%
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

export default function DecisionMakingScreen() {
  return (
    <ScreenWrapper>
      <DecisionMakingContent />
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  input: {
    width: '100%',
    padding: theme.spacing.medium,
    backgroundColor: theme.colors.cardBackground,
    color: theme.colors.textSecondary,
    borderRadius: theme.radius.small,
    marginBottom: theme.spacing.large,
  },
  photo: { width: '100%', height: 180, marginBottom: theme.spacing.large },
  result: {
    width: '100%',
    padding: theme.spacing.large,
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.radius.medium,
    gap: theme.spacing.small,
  },
});
