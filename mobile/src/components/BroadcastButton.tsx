import React from 'react';
import { Pressable, Text, StyleSheet, ActivityIndicator, View } from 'react-native';
import { colors } from '../theme/colors';
import type { BroadcastPhase } from '../types';

interface Props {
  phase: BroadcastPhase;
  onPress: () => void;
  disabled?: boolean;
}

export function BroadcastButton({ phase, onPress, disabled }: Props): JSX.Element {
  const isBusy = phase === 'connecting' || phase === 'requesting-permission' || phase === 'stopping';
  const isLive = phase === 'live';
  const label = isLive ? 'Stop Broadcast' : isBusy ? 'Please wait…' : 'Start Broadcast';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || isBusy}
      style={({ pressed }) => [
        styles.btn,
        isLive ? styles.btnLive : styles.btnStart,
        (disabled || isBusy) && styles.btnDisabled,
        pressed && !disabled && !isBusy && styles.btnPressed,
      ]}
    >
      <View style={styles.row}>
        {isBusy && <ActivityIndicator color={colors.text} style={styles.spinner} />}
        <Text style={styles.label}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  btnStart: { backgroundColor: colors.accent },
  btnLive: { backgroundColor: colors.live },
  btnDisabled: { opacity: 0.55 },
  btnPressed: { transform: [{ scale: 0.98 }] },
  row: { flexDirection: 'row', alignItems: 'center' },
  spinner: { marginRight: 10 },
  label: { color: colors.text, fontSize: 16, fontWeight: '700', letterSpacing: 0.4 },
});
