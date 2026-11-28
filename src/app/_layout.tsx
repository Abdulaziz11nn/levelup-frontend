import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { GoalProvider } from '@/context/goal-context';
import { i18nReady } from '@/i18n';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [isI18nReady, setIsI18nReady] = useState(false);
  const [initializationError, setInitializationError] = useState<string | null>(null);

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
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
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
    backgroundColor: '#0a0a1a',
  },
});
