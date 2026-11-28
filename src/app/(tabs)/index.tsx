import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import Avatar2D from '@/components/Avatar2D';
import { useGoal } from '@/context/goal-context';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { persistAppLanguage, supportedLanguages, type AppLanguage } from '@/i18n';

const languageLabels: Record<AppLanguage, string> = {
  en: 'EN',
  ru: 'RU',
  pl: 'PL',
  kk: 'KZ',
};

export default function HomeScreen() {
  const { goal, isGoalLoaded, persistenceError } = useGoal();
  const { t, i18n } = useTranslation();
  const [isChangingLanguage, setIsChangingLanguage] = useState(false);
  const [languageChangeError, setLanguageChangeError] = useState<string | null>(null);

  async function changeLanguage(language: AppLanguage) {
    setLanguageChangeError(null);
    setIsChangingLanguage(true);
    try {
      await persistAppLanguage(language);
      await i18n.changeLanguage(language);
    } catch (reason) {
      setLanguageChangeError(
        reason instanceof Error ? reason.message : t('common.languageChangeFailed'),
      );
    } finally {
      setIsChangingLanguage(false);
    }
  }

  const languageSwitcher = (
    <View style={styles.languageSwitcher}>
      {supportedLanguages.map((language) => (
        <TouchableOpacity
          key={language}
          style={[
            styles.languageButton,
            i18n.resolvedLanguage === language && styles.languageButtonSelected,
          ]}
          onPress={() => void changeLanguage(language)}
          disabled={isChangingLanguage}
          accessibilityRole="button"
          accessibilityLabel={t('common.selectLanguage', {
            language: t(`languages.${language}`),
          })}
          accessibilityState={{
            selected: i18n.resolvedLanguage === language,
            disabled: isChangingLanguage,
          }}
        >
          <ThemedText
            style={[
              styles.languageButtonText,
              i18n.resolvedLanguage === language && styles.languageButtonTextSelected,
            ]}
          >
            {languageLabels[language]}
          </ThemedText>
        </TouchableOpacity>
      ))}
    </View>
  );
  const languageChangeFeedback = languageChangeError ? (
    <ThemedText style={styles.languageChangeError}>{languageChangeError}</ThemedText>
  ) : null;

  useEffect(() => {
    if (isGoalLoaded && goal) {
      router.replace('/explore');
    }
  }, [goal, isGoalLoaded]);

  if (!isGoalLoaded) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          {languageSwitcher}
          {languageChangeFeedback}
          <View style={styles.loading}>
            <ActivityIndicator color="#00C896" />
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {languageSwitcher}
        {languageChangeFeedback}

        <View style={styles.content}>
          <View style={styles.hero}>
            <ThemedText style={styles.emoji}>⚡</ThemedText>
            <Avatar2D size={128} />
            <ThemedText style={styles.title}>LEVELUP</ThemedText>
            <ThemedText style={styles.subtitle}>{t('home.subtitle')}</ThemedText>
          </View>

          <View style={styles.badges}>
            <View style={styles.badge}>
              <ThemedText style={styles.badgeText}>{t('home.sport')}</ThemedText>
            </View>
            <View style={styles.badge}>
              <ThemedText style={styles.badgeText}>{t('home.mind')}</ThemedText>
            </View>
            <View style={styles.badge}>
              <ThemedText style={styles.badgeText}>{t('home.food')}</ThemedText>
            </View>
          </View>

          <ThemedText style={styles.tagline}>
            {t('home.tagline')}
          </ThemedText>

          {persistenceError ? (
            <ThemedText style={styles.persistenceError}>
              {t('home.persistenceError', { error: persistenceError })}
            </ThemedText>
          ) : null}

          <TouchableOpacity style={styles.button} onPress={() => router.push('/onboarding')}>
            <ThemedText style={styles.buttonText}>{t('home.start')}</ThemedText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a1a',
  },
  safeArea: {
    flex: 1,
    alignItems: 'stretch',
    paddingHorizontal: 24,
  },
  languageSwitcher: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 8,
  },
  languageButton: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#33334f',
    backgroundColor: '#111130',
  },
  languageButtonSelected: {
    borderColor: '#00C896',
    backgroundColor: '#003d31',
  },
  languageButtonText: {
    color: '#aaa',
    fontSize: 11,
    fontWeight: 'bold',
  },
  languageButtonTextSelected: {
    color: '#00C896',
  },
  languageChangeError: {
    color: '#FF8A8A',
    fontSize: 11,
    textAlign: 'center',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    alignItems: 'center',
    gap: 10,
  },
  emoji: {
    fontSize: 56,
  },
  title: {
    fontSize: 52,
    fontWeight: 'bold',
    letterSpacing: 6,
    color: '#ffffff',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 11,
    letterSpacing: 4,
    color: '#00C896',
    textAlign: 'center',
  },
  badges: {
    flexDirection: 'row',
    gap: 12,
  },
  badge: {
    backgroundColor: '#111130',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#00C896',
  },
  badgeText: {
    color: '#00C896',
    fontSize: 12,
    fontWeight: 'bold',
  },
  tagline: {
    fontSize: 13,
    color: '#888',
    letterSpacing: 1,
    textAlign: 'center',
  },
  persistenceError: {
    color: '#FF8A8A',
    textAlign: 'center',
  },
  button: {
    backgroundColor: '#00C896',
    paddingHorizontal: 52,
    paddingVertical: 18,
    borderRadius: 32,
    marginTop: 8,
  },
  buttonText: {
    color: '#000000',
    fontWeight: 'bold',
    fontSize: 16,
    letterSpacing: 2,
  },
});