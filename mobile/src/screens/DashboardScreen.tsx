import React, { useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { StatusBadge } from '../components/StatusBadge';
import { StreamKeyForm } from '../components/StreamKeyForm';
import { BroadcastButton } from '../components/BroadcastButton';
import { useBroadcastStore } from '../state/useBroadcastStore';
import { PermissionsService } from '../services/PermissionsService';
import { ScreenCaptureService } from '../services/ScreenCaptureService';

export function DashboardScreen(): JSX.Element {
  const { phase, config, setConfig, setPhase, setError, errorMessage } =
    useBroadcastStore();

  useEffect(() => {
    const subState = ScreenCaptureService.onState((s) => {
      if (s === 'started') setPhase('live');
      else if (s === 'stopped') setPhase('idle');
      else if (s === 'error') setPhase('error');
    });
    const subErr = ScreenCaptureService.onError((e) => setError(e.message));
    return () => {
      subState?.remove();
      subErr?.remove();
    };
  }, [setPhase, setError]);

  const canStart = useMemo(
    () =>
      config.streamKey.trim().length > 0 &&
      /^rtmps:\/\//i.test(config.rtmpsUrl) &&
      /^wss?:\/\//i.test(config.relayUrl) &&
      config.relayToken.trim().length > 0,
    [config],
  );

  const onToggle = useCallback(async () => {
    if (phase === 'live') {
      setPhase('stopping');
      try {
        await ScreenCaptureService.stop();
      } catch (err) {
        setError((err as Error).message);
      }
      return;
    }
    if (!canStart) {
      Alert.alert('Missing details', 'Fill in every field before going live.');
      return;
    }
    setPhase('requesting-permission');
    const ok = await PermissionsService.ensureAndroidPermissions(true);
    if (!ok) {
      setError('Permissions denied — cannot start broadcast.');
      return;
    }
    setPhase('connecting');
    try {
      await ScreenCaptureService.start({
        relayUrl: config.relayUrl,
        relayToken: config.relayToken,
        rtmpsUrl: config.rtmpsUrl,
        streamKey: config.streamKey,
        includeMic: true,
      });
    } catch (err) {
      setError((err as Error).message);
    }
  }, [phase, canStart, config, setPhase, setError]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.brand}>LunaCast</Text>
            <Text style={styles.tagline}>by Luna Engr</Text>
          </View>

          <StatusBadge phase={phase} />

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Facebook Live</Text>
            <Text style={styles.cardSubtitle}>
              Paste the RTMPS URL and Stream Key from your Facebook Live producer.
            </Text>
            <StreamKeyForm
              disabled={phase !== 'idle' && phase !== 'error'}
              fields={[
                {
                  label: 'RTMPS URL',
                  value: config.rtmpsUrl,
                  onChangeText: (rtmpsUrl) => setConfig({ rtmpsUrl }),
                  placeholder: 'rtmps://live-api-s.facebook.com:443/rtmp/',
                  keyboardType: 'url',
                },
                {
                  label: 'Stream Key',
                  value: config.streamKey,
                  onChangeText: (streamKey) => setConfig({ streamKey }),
                  placeholder: 'FB-xxxxx-...',
                  secure: true,
                },
              ]}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Relay</Text>
            <Text style={styles.cardSubtitle}>
              WebSocket endpoint on your LunaCast relay. The relay pushes RTMPS to Facebook — no re-encode.
            </Text>
            <StreamKeyForm
              disabled={phase !== 'idle' && phase !== 'error'}
              fields={[
                {
                  label: 'Relay URL',
                  value: config.relayUrl,
                  onChangeText: (relayUrl) => setConfig({ relayUrl }),
                  placeholder: 'wss://relay.example.com/ingest',
                  keyboardType: 'url',
                },
                {
                  label: 'Relay Token',
                  value: config.relayToken,
                  onChangeText: (relayToken) => setConfig({ relayToken }),
                  placeholder: 'Bearer token',
                  secure: true,
                },
              ]}
            />
          </View>

          {errorMessage && (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {errorMessage}
            </Text>
          )}

          <BroadcastButton phase={phase} onPress={onToggle} disabled={!canStart} />

          <Text style={styles.footnote}>
            {ScreenCaptureService.platformNote()} Once the broadcast starts, switch to your
            Wi-Fi camera app — LunaCast keeps capturing in the background.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 48 },
  header: { marginBottom: 20 },
  brand: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: 0.5 },
  tagline: { color: colors.accentSoft, marginTop: 2, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 18,
    marginTop: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 4 },
  cardSubtitle: { color: colors.textDim, fontSize: 13, marginBottom: 14, lineHeight: 18 },
  error: {
    color: colors.live,
    marginTop: 14,
    fontWeight: '600',
  },
  footnote: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 20,
    lineHeight: 18,
  },
});
