import { useRef, useState } from 'react';
import { Image, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useImage } from '@shopify/react-native-skia';
import { decodeAudioData } from 'react-native-audio-api';
import {
  models,
  useDecisionMaker,
  type DecisionInput,
  type DecisionResult,
} from 'react-native-executorch';

import { Button } from '../../components/Button';
import { ModelStatus } from '../../components/ModelStatus';
import ScreenWrapper from '../../components/ScreenWrapper';
import { DecisionOutput, Selector } from '../../components/DecisionControls';
import { VoiceInput } from '../../components/VoiceInput';
import { AUDIO_SAMPLE_RATE, SAMPLE_AUDIO, SAMPLE_IMAGE } from '../../constants/media';
import { commonStyles, theme } from '../../theme';
import { getImage, skImageToBuffer } from '../../utils';

const EXAMPLES = {
  Text: {
    'Choice': ['Which team should handle this message?', 'Billing, Technical support, Sales'],
    'Yes / No': ['Does the customer want a refund?', ''],
    'Rating': ['How urgent is this request?', 'Low, Medium, High, Critical'],
  },
  Photo: {
    'Choice': ['What is the main subject?', 'Person, Animal, Landscape, Food'],
    'Yes / No': ['Is there a cat in this photo?', ''],
    'Rating': ['How close is the subject to the camera?', 'Far away, Nearby, Close up'],
  },
  Audio: {
    'Choice': ['Which language is spoken?', 'English, Spanish, French, German'],
    'Yes / No': ['Is someone speaking?', ''],
    'Rating': ['How clear is the speech?', 'Unclear, Understandable, Very clear'],
  },
} as const;

type Source = keyof typeof EXAMPLES;
type Mode = keyof typeof EXAMPLES.Text;

function decisionOptions(mode: Mode, labels: string[]) {
  switch (mode) {
    case 'Choice':
      return {
        type: 'choice',
        choices: Object.fromEntries(labels.map((label) => [label, ''])),
      } as const;
    case 'Rating':
      return { type: 'score', levels: labels } as const;
    case 'Yes / No':
      return { type: 'boolean' } as const;
  }
}

function DecisionMakingContent() {
  const {
    decide,
    isReady,
    downloadProgress,
    error: modelError,
  } = useDecisionMaker(models.decisionMaking.D1_OMNI_600M.DEFAULT);
  const scroll = useRef<ScrollView>(null);
  const [source, setSource] = useState<Source>('Text');
  const [mode, setMode] = useState<Mode>('Choice');
  const [text, setText] = useState(
    'I was charged twice for my order. Please refund the second payment.'
  );
  const [photo, setPhoto] = useState(SAMPLE_IMAGE);
  const [audio, setAudio] = useState<Float32Array>();
  const [question, setQuestion] = useState<string>(EXAMPLES.Text.Choice[0]);
  const [options, setOptions] = useState<string>(EXAMPLES.Text.Choice[1]);
  const [result, setResult] = useState<{ answer: DecisionResult; ms: number }>();
  const [running, setRunning] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string>();

  const image = useImage(source === 'Photo' ? photo : null, (reason) => setError(reason.message));
  const labels = options
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const busy = running || recording;
  const hasInput = source === 'Text' ? Boolean(text.trim()) : source !== 'Photo' || Boolean(image);

  function resetResult() {
    setError(undefined);
    setResult(undefined);
  }

  function select(nextSource: Source, nextMode: Mode) {
    const [prompt, answers] = EXAMPLES[nextSource][nextMode];
    setSource(nextSource);
    setMode(nextMode);
    setQuestion(prompt);
    setOptions(answers);
    resetResult();
  }

  async function pickPhoto(camera: boolean) {
    try {
      const uri = await getImage(camera);
      if (uri) {
        setPhoto(uri);
        resetResult();
      }
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function run() {
    if (!decide || busy || !hasInput) return;
    Keyboard.dismiss();
    resetResult();

    const max = mode === 'Rating' ? 10 : 32;
    if (
      mode !== 'Yes / No' &&
      (labels.length < 2 || labels.length > max || new Set(labels).size !== labels.length)
    ) {
      setError(`Enter 2 to ${max} different options, separated by commas.`);
      return;
    }

    setRunning(true);
    try {
      const input = { ...decisionOptions(mode, labels), instructions: question.trim() };
      let request: DecisionInput;
      switch (source) {
        case 'Text':
          request = { ...input, state: text.trim() };
          break;
        case 'Photo':
          if (!image) return;
          request = { ...input, image: skImageToBuffer(image) };
          break;
        case 'Audio': {
          const samples =
            audio ?? (await decodeAudioData(SAMPLE_AUDIO, AUDIO_SAMPLE_RATE)).getChannelData(0);
          request = { ...input, audio: samples };
          break;
        }
      }

      const start = performance.now();
      const answer = await decide(request);
      setResult({ answer, ms: Math.round(performance.now() - start) });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRunning(false);
    }
  }

  return (
    <ScrollView
      ref={scroll}
      style={commonStyles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Text style={styles.caption}>D1 Omni 600M · Runs on this device</Text>
      <Selector
        options={['Text', 'Photo', 'Audio']}
        value={source}
        disabled={busy}
        onChange={(value) => select(value, mode)}
      />
      {source === 'Text' && (
        <TextInput
          style={styles.field}
          accessibilityLabel="Input text"
          multiline
          value={text}
          placeholder="Enter text to evaluate"
          editable={!busy}
          onChangeText={(value) => {
            setText(value);
            resetResult();
          }}
        />
      )}
      {source === 'Photo' && (
        <>
          <Image source={{ uri: photo }} style={styles.photo} resizeMode="contain" />
          <View style={styles.row}>
            <Button
              title="Camera"
              variant="secondary"
              disabled={busy}
              onPress={() => pickPhoto(true)}
            />
            <Button
              title="Library"
              variant="secondary"
              disabled={busy}
              onPress={() => pickPhoto(false)}
            />
          </View>
        </>
      )}
      {source === 'Audio' && (
        <VoiceInput
          audio={audio}
          recording={recording}
          disabled={running}
          onRecording={setRecording}
          onError={setError}
          onChange={(samples) => {
            setAudio(samples);
            resetResult();
          }}
        />
      )}
      <Selector
        options={['Choice', 'Yes / No', 'Rating']}
        value={mode}
        disabled={busy}
        onChange={(value) => select(source, value)}
      />
      <Text style={styles.label}>Question</Text>
      <TextInput
        style={styles.field}
        accessibilityLabel="Question"
        multiline
        value={question}
        editable={!busy}
        onChangeText={(value) => {
          setQuestion(value);
          resetResult();
        }}
      />
      {mode !== 'Yes / No' && (
        <>
          <Text style={styles.label}>
            {mode === 'Rating' ? 'Levels from low to high' : 'Choices'} · comma-separated
          </Text>
          <TextInput
            style={styles.field}
            accessibilityLabel="Options"
            multiline
            value={options}
            editable={!busy}
            onChangeText={(value) => {
              setOptions(value);
              resetResult();
            }}
          />
        </>
      )}
      <ModelStatus
        isReady={isReady}
        downloadProgress={downloadProgress}
        error={modelError?.message ?? error}
        modelTypeLabel="D1 Omni 600M"
      />
      <View style={styles.row}>
        <Button
          title="Decide"
          onPress={run}
          loading={running}
          disabled={!isReady || recording || !hasInput || !question.trim()}
        />
      </View>
      {result && (
        <View
          onLayout={({ nativeEvent }) => scroll.current?.scrollTo({ y: nativeEvent.layout.y - 72 })}
        >
          <DecisionOutput {...result} levels={labels} />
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
  content: { padding: 16, paddingBottom: 48, gap: 10 },
  caption: { ...theme.typography.body, color: theme.colors.textMuted, textAlign: 'center' },
  label: { color: theme.colors.strongPrimary, fontWeight: '600' },
  field: {
    padding: 12,
    fontSize: 16,
    color: theme.colors.textSecondary,
    backgroundColor: theme.colors.cardBackground,
    borderRadius: theme.radius.small,
  },
  photo: { height: 144 },
  row: { flexDirection: 'row', gap: 8 },
});
