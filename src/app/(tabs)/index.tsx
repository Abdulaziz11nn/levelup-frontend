import { ThemedText } from '@/components/themed-text';
import { FitnessBackground } from '@/components/fitness-background';
import { WelcomeCharacter } from '@/components/welcome-character';
import { FitnessColors } from '@/constants/fitness';
import { useGoal } from '@/context/goal-context';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const insets = useSafeAreaInsets();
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
      <FitnessBackground style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          {languageSwitcher}
          {languageChangeFeedback}
          <View style={styles.loading}>
            <ActivityIndicator color={FitnessColors.orange} />
          </View>
        </SafeAreaView>
      </FitnessBackground>
    );
  }

  return (
    <FitnessBackground style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.languageRow}>
            {languageSwitcher}
            {languageChangeFeedback}
          </View>
          <View style={styles.decorations} pointerEvents="none">
            <View style={styles.orangeCircle} />
            <View style={styles.yellowCircle} />
            <View style={[styles.leaf, styles.leafLeft]} />
            <View style={[styles.leaf, styles.leafRight]} />
          </View>
          <View style={styles.hero}>
            <ThemedText style={styles.brand}>LEVELUP</ThemedText>
            <WelcomeCharacter size={230} autoPlay loop />
            <ThemedText style={styles.title}>{t('home.welcomeTitle')}</ThemedText>
            <ThemedText style={styles.subtitle}>{t('home.welcomeSubtitle')}</ThemedText>
            <ThemedText style={styles.tagline}>{t('home.tagline')}</ThemedText>
          </View>

          {persistenceError ? (
            <ThemedText style={styles.persistenceError}>
              {t('home.persistenceError', { error: persistenceError })}
            </ThemedText>
          ) : null}

          <TouchableOpacity
            style={styles.button}
            onPress={() => router.push('/onboarding')}
            accessibilityRole="button"
          >
            <ThemedText style={styles.buttonText}>{t('home.start')}</ThemedText>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </FitnessBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    alignItems: 'stretch',
    paddingHorizontal: 20,
  },
  languageRow: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 8,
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
    borderRadius: 14,
    borderWidth: 1,
    borderColor: FitnessColors.border,
    backgroundColor: FitnessColors.card,
  },
  languageButtonSelected: {
    borderColor: FitnessColors.orange,
    backgroundColor: '#FFF0E9',
  },
  languageButtonText: {
    color: FitnessColors.secondaryText,
    fontSize: 11,
    fontWeight: 'bold',
  },
  languageButtonTextSelected: {
    color: FitnessColors.orange,
  },
  languageChangeError: {
    color: FitnessColors.red,
    fontSize: 11,
    textAlign: 'center',
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 28,
    gap: 20,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: {
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
  },
  brand: {
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 5,
    color: FitnessColors.orange,
    textAlign: 'center',
  },
  title: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '800',
    color: FitnessColors.text,
    textAlign: 'center',
    maxWidth: 520,
  },
  subtitle: {
    fontSize: 15,
    color: FitnessColors.secondaryText,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 14,
    lineHeight: 21,
    color: FitnessColors.secondaryText,
    textAlign: 'center',
    maxWidth: 360,
  },
  decorations: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  persistenceError: {
    color: FitnessColors.red,
    textAlign: 'center',
  },
  orangeCircle: {
    position: 'absolute',
    top: 125,
    left: -52,
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: 'rgba(255,107,53,0.12)',
  },
  yellowCircle: {
    position: 'absolute',
    right: -34,
    top: 265,
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: 'rgba(250,204,21,0.22)',
  },
  leaf: {
    position: 'absolute',
    width: 30,
    height: 54,
    borderRadius: 30,
    backgroundColor: 'rgba(34,197,94,0.55)',
  },
  leafLeft: {
    left: 18,
    bottom: 116,
    transform: [{ rotate: '-35deg' }],
  },
  leafRight: {
    right: 24,
    bottom: 100,
    transform: [{ rotate: '38deg' }],
  },
  button: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: FitnessColors.orange,
    paddingHorizontal: 28,
    paddingVertical: 17,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: FitnessColors.yellow,
    alignItems: 'center',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 17,
    letterSpacing: 1,
  },
});