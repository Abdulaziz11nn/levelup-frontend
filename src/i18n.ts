import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en.json';
import kk from './locales/kk.json';
import pl from './locales/pl.json';
import ru from './locales/ru.json';

export const supportedLanguages = ['en', 'ru', 'pl', 'kk'] as const;
export type AppLanguage = (typeof supportedLanguages)[number];

const LANGUAGE_STORAGE_KEY = '@levelup/language';

function resolveLanguage(language: string | null | undefined): AppLanguage {
  const languageCode = language?.split(/[-_]/, 1)[0]?.toLowerCase();
  return supportedLanguages.find((supported) => supported === languageCode) ?? 'en';
}

export const i18nReady = (async () => {
  const storedLanguage = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  const deviceLanguage = getLocales()[0]?.languageCode;

  await i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      kk: { translation: kk },
      pl: { translation: pl },
      ru: { translation: ru },
    },
    lng: resolveLanguage(storedLanguage ?? deviceLanguage),
    fallbackLng: 'en',
    supportedLngs: [...supportedLanguages],
    interpolation: {
      escapeValue: false,
    },
  });
})();

export async function persistAppLanguage(language: AppLanguage): Promise<void> {
  await i18nReady;
  await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, language);
}

export async function setAppLanguage(language: AppLanguage): Promise<void> {
  await persistAppLanguage(language);
  await i18n.changeLanguage(language);
}

export default i18n;
