import { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { setAppLanguage, supportedLanguages, type AppLanguage } from '@/i18n';
import { FitnessColors } from '@/constants/fitness';

import { ThemedText } from './themed-text';

const languageLabels: Record<AppLanguage, string> = {
  en: 'EN',
  ru: 'RU',
  pl: 'PL',
  kk: 'KZ',
};

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const [isChanging, setIsChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function selectLanguage(language: AppLanguage) {
    setError(null);
    setIsChanging(true);
    try {
      await setAppLanguage(language);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('common.languageChangeFailed'));
    } finally {
      setIsChanging(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.options}>
        {supportedLanguages.map((language) => {
          const isSelected = i18n.resolvedLanguage === language;
          return (
            <TouchableOpacity
              key={language}
              style={[styles.option, isSelected && styles.optionSelected]}
              onPress={() => void selectLanguage(language)}
              disabled={isChanging}
              accessibilityRole="button"
              accessibilityLabel={t('common.selectLanguage', {
                language: t(`languages.${language}`),
              })}
              accessibilityState={{ selected: isSelected, disabled: isChanging }}
            >
              <ThemedText style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                {languageLabels[language]}
              </ThemedText>
            </TouchableOpacity>
          );
        })}
      </View>
      {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  options: {
    flexDirection: 'row',
    gap: 8,
  },
  option: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: FitnessColors.border,
    backgroundColor: FitnessColors.card,
  },
  optionSelected: {
    borderColor: FitnessColors.orange,
    backgroundColor: '#FFF0E9',
  },
  optionText: {
    color: FitnessColors.secondaryText,
    fontSize: 11,
    fontWeight: 'bold',
  },
  optionTextSelected: {
    color: FitnessColors.orange,
  },
  error: {
    maxWidth: 220,
    color: FitnessColors.red,
    fontSize: 11,
    textAlign: 'right',
  },
});
