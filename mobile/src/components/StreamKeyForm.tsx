import React from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { colors } from '../theme/colors';

interface Field {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secure?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'url';
}

interface Props {
  disabled: boolean;
  fields: Field[];
}

export function StreamKeyForm({ disabled, fields }: Props): JSX.Element {
  return (
    <View>
      {fields.map((f) => (
        <View key={f.label} style={styles.group}>
          <Text style={styles.label}>{f.label}</Text>
          <TextInput
            style={[styles.input, disabled && styles.inputDisabled]}
            value={f.value}
            onChangeText={f.onChangeText}
            placeholder={f.placeholder}
            placeholderTextColor={colors.textDim}
            editable={!disabled}
            secureTextEntry={f.secure}
            autoCapitalize={f.autoCapitalize ?? 'none'}
            autoCorrect={false}
            keyboardType={f.keyboardType ?? 'default'}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 14 },
  label: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 15,
  },
  inputDisabled: { opacity: 0.55 },
});
