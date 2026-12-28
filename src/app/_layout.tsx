import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';

import { GoalProvider } from '@/context/goal-context';
import { FitnessColors } from '@/constants/fitness';
import { i18nReady } from '@/i18n';
import { finishActiveUsageSession, startActiveUsageSession } from '@/utils/app-usage';

export default function RootLayout() {
  const [isI18nReady, setIsI18nReady] = useState(false);
  const [initializationError, setInitializationError] = useState<string | null>(null);

  useEffect(() => {
    startActiveUsageSession();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        startActiveUsageSession();
      } else {
        void finishActiveUsageSession().catch((error: unknown) => {
          console.error('Failed to save active app usage time.', error);
        });
      }
    });

    return () => {
      subscription.remove();
      void finishActiveUsageSession().catch((error: unknown) => {
        console.error('Failed to save active app usage time.', error);
      });
    };
  }, []);

  useEffect(() => {
    let isActive = true;
    void i18nReady
      .then(() => {
        if (isActive) {
          setIsI18nReady(true);
        }
      })
      .catch((error: unknown) => {
        if (isActive) {
          setInitializationError(
            error instanceof Error ? error.message : 'Failed to initialize translations.',
          );
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  if (!isI18nReady) {
    return (
      <View style={styles.loading}>
        {initializationError ? <Text>{initializationError}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  return (
    <GoalProvider>
      <ThemeProvider value={DefaultTheme}>
        <Stack screenOptions={{ headerShown: false }} />
      </ThemeProvider>
    </GoalProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FitnessColors.background,
  },
});
