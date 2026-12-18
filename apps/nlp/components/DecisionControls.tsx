import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DecisionResult } from 'react-native-executorch';
import { theme } from '../theme';

interface SelectorProps<T extends string> {
  options: readonly T[];
  value: T;
  disabled: boolean;
  onChange: (value: T) => void;
}

export function Selector<T extends string>({
  options,
  value,
  disabled,
  onChange,
}: SelectorProps<T>) {
  return (
    <View style={styles.tabs}>
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityState={{ selected: option === value }}
          disabled={disabled || option === value}
          onPress={() => onChange(option)}
          style={[styles.tab, option === value && styles.selected]}
        >
          <Text style={[styles.tabText, option === value && styles.selectedText]}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

interface OutputProps {
  answer: DecisionResult;
  levels: string[];
  ms: number;
}

export function DecisionOutput({ answer, levels, ms }: OutputProps) {
  let title: string;
  let rows: [string, number][];

  switch (answer.type) {
    case 'choice':
      title = answer.label;
      rows = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1]);
      break;
    case 'boolean':
      title = answer.value ? 'Yes' : 'No';
      rows = [
        ['Yes', answer.probability],
        ['No', 1 - answer.probability],
      ];
      break;
    case 'score':
      title = `${answer.score.toFixed(2)} / ${levels.length - 1}`;
      rows = levels.map((level, index) => [`${index} · ${level}`, answer.probabilities[index]!]);
      break;
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.timing}>{ms} ms</Text>
      </View>
      {rows.map(([label, probability]) => (
        <View key={label}>
          <View style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <Text style={theme.typography.body}>{(probability * 100).toFixed(1)}%</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${probability * 100}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    backgroundColor: theme.colors.lightBorder,
    padding: 3,
    borderRadius: theme.radius.medium,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    borderRadius: theme.radius.small,
  },
  tabText: { color: theme.colors.primary, fontWeight: '600' },
  selected: { backgroundColor: theme.colors.strongPrimary },
  selectedText: { color: theme.colors.textPrimary },
  card: {
    backgroundColor: theme.colors.cardBackground,
    padding: 16,
    borderRadius: theme.radius.medium,
    gap: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { ...theme.typography.title, color: theme.colors.primary, flexShrink: 1 },
  timing: { color: theme.colors.textMuted },
  label: { ...theme.typography.body, flexShrink: 1 },
  track: { height: 6, backgroundColor: theme.colors.lightBorder, borderRadius: 3, marginTop: 6 },
  fill: { height: 6, backgroundColor: theme.colors.accent, borderRadius: 3 },
});
