import { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { setAppLanguage, supportedLanguages, type AppLanguage } from '@/i18n';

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
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#33334f',
    backgroundColor: '#111130',
  },
  optionSelected: {
    borderColor: '#00C896',
    backgroundColor: '#003d31',
  },
  optionText: {
    color: '#aaa',
    fontSize: 11,
    fontWeight: 'bold',
  },
  optionTextSelected: {
    color: '#00C896',
  },
  error: {
    maxWidth: 220,
    color: '#FF8A8A',
    fontSize: 11,
    textAlign: 'right',
  },
});
