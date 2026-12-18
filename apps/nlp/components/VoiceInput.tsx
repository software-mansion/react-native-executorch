import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AudioManager, AudioRecorder } from 'react-native-audio-api';

import { Button } from './Button';
import { AUDIO_SAMPLE_RATE } from '../constants/media';
import { theme } from '../theme';

const MAX_SECONDS = 30;

interface VoiceInputProps {
  audio?: Float32Array;
  disabled: boolean;
  recording: boolean;
  onRecording: (recording: boolean) => void;
  onError: (message: string) => void;
  onChange: (audio?: Float32Array) => void;
}

export function VoiceInput({
  audio,
  disabled,
  recording,
  onRecording,
  onError,
  onChange,
}: VoiceInputProps) {
  const recorder = useRef<AudioRecorder | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [pending, setPending] = useState(false);
  const samples = useRef<Float32Array | null>(null);
  const length = useRef(0);

  useEffect(
    () => () => {
      recorder.current?.clearOnAudioReady();
      recorder.current?.stop().catch(() => {});
      recorder.current = null;
    },
    []
  );

  async function stop() {
    const active = recorder.current;
    if (!active) return;

    recorder.current = null;
    active.clearOnAudioReady();
    setPending(true);
    try {
      const stopped = await active.stop();
      if (stopped.status === 'error') throw new Error(stopped.message);

      if (samples.current && length.current) {
        onChange(samples.current.slice(0, length.current));
      } else {
        onError('No audio captured. Try a longer recording.');
      }
    } catch (reason) {
      onError(String(reason));
    } finally {
      samples.current = null;
      setPending(false);
      onRecording(false);
    }
  }

  async function start() {
    const active = new AudioRecorder();
    recorder.current = active;
    setPending(true);
    onRecording(true);
    setSeconds(0);

    try {
      if ((await AudioManager.requestRecordingPermissions()) !== 'Granted') {
        throw new Error('Allow microphone access to record a clip.');
      }
      if (recorder.current !== active) return;

      AudioManager.setAudioSessionOptions({
        iosCategory: 'playAndRecord',
        iosOptions: ['defaultToSpeaker'],
      });
      const data = new Float32Array(AUDIO_SAMPLE_RATE * MAX_SECONDS);
      samples.current = data;
      length.current = 0;
      const subscription = active.onAudioReady(
        { sampleRate: AUDIO_SAMPLE_RATE, bufferLength: AUDIO_SAMPLE_RATE / 10, channelCount: 1 },
        ({ buffer }) => {
          const chunk = buffer.getChannelData(0).subarray(0, data.length - length.current);
          data.set(chunk, length.current);
          length.current += chunk.length;
          setSeconds(length.current / AUDIO_SAMPLE_RATE);
          if (length.current === data.length) stop();
        }
      );
      if (subscription.status === 'error') throw new Error(subscription.message);
      const started = await active.start();
      if (recorder.current !== active) {
        await active.stop();
        return;
      }
      if (started.status === 'error') throw new Error(started.message);
    } catch (reason) {
      active.clearOnAudioReady();
      samples.current = null;
      recorder.current = null;
      onError(String(reason));
      onRecording(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Text style={theme.typography.body}>
        {recording
          ? `Recording · ${seconds.toFixed(1)} / ${MAX_SECONDS} s`
          : audio
            ? `Your recording · ${(audio.length / AUDIO_SAMPLE_RATE).toFixed(1)} s`
            : 'Sample · John F. Kennedy’s inaugural address'}
      </Text>
      <View style={styles.row}>
        <Button
          variant="secondary"
          title={recording ? 'Stop' : 'Record'}
          onPress={recording ? stop : start}
          disabled={disabled || pending}
        />
        {audio && !recording && (
          <Button
            variant="secondary"
            title="Use sample"
            onPress={() => onChange()}
            disabled={disabled}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: 8 } });
