import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'react-native';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { colors } from './src/theme/colors';

export default function App(): JSX.Element {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={colors.bg} />
      <DashboardScreen />
    </SafeAreaProvider>
  );
}
