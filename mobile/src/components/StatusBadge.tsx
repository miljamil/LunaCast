import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';
import type { BroadcastPhase } from '../types';

const LABELS: Record<BroadcastPhase, string> = {
  idle: 'Ready',
  'requesting-permission': 'Requesting permission…',
  connecting: 'Connecting…',
  live: 'LIVE',
  stopping: 'Stopping…',
  error: 'Error',
};

const DOT_COLOR: Record<BroadcastPhase, string> = {
  idle: colors.textDim,
  'requesting-permission': colors.warn,
  connecting: colors.warn,
  live: colors.live,
  stopping: colors.warn,
  error: colors.live,
};

interface Props {
  phase: BroadcastPhase;
}

export function StatusBadge({ phase }: Props): JSX.Element {
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: DOT_COLOR[phase] }]} />
      <Text style={styles.label}>{LABELS[phase]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
    alignSelf: 'flex-start',
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  label: { color: colors.text, fontWeight: '600', letterSpacing: 0.4 },
});
