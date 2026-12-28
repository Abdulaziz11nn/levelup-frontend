import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FitnessColors } from '@/constants/fitness';
import { useGoal, type Goal, type GoalType } from '@/context/goal-context';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LanguageSwitcher } from '@/components/language-switcher';

type GoalField = {
  key: string;
  numeric?: boolean;
  currency?: boolean;
  options?: string[];
};

type CurrencyCode = 'USD' | 'EUR' | 'PLN' | 'KZT' | 'RUB';

const currencyTokens: { token: string; code: CurrencyCode; isCode?: boolean }[] = [
  { token: 'KZT', code: 'KZT', isCode: true },
  { token: 'USD', code: 'USD', isCode: true },
  { token: 'EUR', code: 'EUR', isCode: true },
  { token: 'PLN', code: 'PLN', isCode: true },
  { token: 'RUB', code: 'RUB', isCode: true },
  { token: 'руб', code: 'RUB' },
  { token: 'zł', code: 'PLN' },
  { token: '₸', code: 'KZT' },
  { token: '€', code: 'EUR' },
  { token: '$', code: 'USD' },
];

function getCurrencyPattern(token: string, isCode: boolean, global = false) {
  const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = isCode
    ? `(^|[^a-z])(${escapedToken})(?=$|[^a-z])`
    : escapedToken;
  return new RegExp(pattern, global ? 'gi' : 'i');
}

function parseCurrencyAmount(value: string) {
  let amountText = value.trim();
  const foundCurrencies = currencyTokens.filter(({ token, isCode }) => {
    return getCurrencyPattern(token, Boolean(isCode)).test(amountText);
  });
  const currencies = new Set(foundCurrencies.map(({ code }) => code));

  if (currencies.size > 1) {
    return null;
  }

  for (const { token, isCode } of foundCurrencies) {
    const pattern = getCurrencyPattern(token, Boolean(isCode), true);
    amountText = isCode
      ? amountText.replace(pattern, (_match, prefix: string) => prefix)
      : amountText.replace(pattern, '');
  }

  const compactAmount = amountText.replace(/[\s\u00a0\u202f]/g, '');
  const hasDot = compactAmount.includes('.');
  const hasComma = compactAmount.includes(',');
  let normalizedAmount = compactAmount;

  if (hasDot && hasComma) {
    const decimalSeparator =
      compactAmount.lastIndexOf('.') > compactAmount.lastIndexOf(',') ? '.' : ',';
    const groupingSeparator = decimalSeparator === '.' ? ',' : '.';
    normalizedAmount = compactAmount
      .split(groupingSeparator)
      .join('')
      .replace(decimalSeparator, '.');
  } else if (hasDot || hasComma) {
    const separator = hasDot ? '.' : ',';
    const separators = compactAmount.split(separator).length - 1;
    if (separators > 1) {
      const groupedPattern = new RegExp(`^-?\\d{1,3}(?:\\${separator}\\d{3})+$`);
      if (!groupedPattern.test(compactAmount)) {
        return null;
      }
      normalizedAmount = compactAmount.split(separator).join('');
    } else if (/^-?\d{1,3}[.,]\d{3}$/.test(compactAmount)) {
      normalizedAmount = compactAmount.replace(separator, '');
    } else {
      normalizedAmount = compactAmount.replace(separator, '.');
    }
  }

  if (!/^-?\d+(?:\.\d+)?$/.test(normalizedAmount)) {
    return null;
  }

  const amount = Number(normalizedAmount);
  if (!Number.isFinite(amount)) {
    return null;
  }

  return {
    amount,
    currency: foundCurrencies[0]?.code,
    display: value.trim(),
  };
}

const goalOptions: GoalType[] = ['fitness', 'book', 'finance', 'habit'];

const fieldsByGoal: Record<GoalType, GoalField[]> = {
  fitness: [
    { key: 'currentWeightKg', numeric: true },
    { key: 'targetWeightKg', numeric: true },
    { key: 'heightCm', numeric: true },
    { key: 'age', numeric: true },
    { key: 'sex', options: ['male', 'female'] },
    { key: 'activityLevel', options: ['low', 'medium', 'high'] },
    { key: 'deadlineWeeks', numeric: true },
  ],
  book: [
    { key: 'bookTitle' },
    { key: 'totalPages', numeric: true },
    { key: 'deadlineDays', numeric: true },
  ],
  finance: [
    { key: 'monthlyIncome', numeric: true, currency: true },
    { key: 'mainSpendingProblem' },
    { key: 'savingsGoal', numeric: true, currency: true },
  ],
  habit: [
    { key: 'habitName' },
    { key: 'daysClean', numeric: true },
    { key: 'reason' },
  ],
};

const numericFields = new Set([
  'currentWeightKg',
  'targetWeightKg',
  'heightCm',
  'age',
  'deadlineWeeks',
  'totalPages',
  'deadlineDays',
  'monthlyIncome',
  'savingsGoal',
  'daysClean',
]);

export default function OnboardingScreen() {
  const { saveGoal, isGoalLoaded } = useGoal();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [selectedGoal, setSelectedGoal] = useState<GoalType | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  function selectGoal(type: GoalType) {
    setSelectedGoal(type);
    setValues({});
    setError('');
  }

  function updateValue(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function submitGoal() {
    if (!selectedGoal) return;

    const fields = fieldsByGoal[selectedGoal];
    const missingField = fields.find((field) => !values[field.key]?.trim());
    if (missingField) {
      setError(
        t('onboarding.errors.enterField', {
          field: t(`onboarding.fields.${missingField.key}`),
        }),
      );
      return;
    }

    const goal: Goal = { type: selectedGoal };
    for (const field of fields) {
      const value = values[field.key].trim();
      if (numericFields.has(field.key)) {
        const parsedCurrency = field.currency ? parseCurrencyAmount(value) : null;
        const number = parsedCurrency?.amount ?? Number(value);
        if (!Number.isFinite(number) || number < 0 || (number === 0 && field.key !== 'daysClean')) {
          setError(
            t('onboarding.errors.invalidNumber', {
              field: t(`onboarding.fields.${field.key}`),
            }),
          );
          return;
        }
        goal[field.key] = number;
        if (parsedCurrency) {
          goal[`${field.key}Display`] = parsedCurrency.display;
          if (parsedCurrency.currency) {
            goal[`${field.key}Currency`] = parsedCurrency.currency;
          }
        }
      } else {
        goal[field.key] = value;
      }
    }

    setIsSubmitting(true);
    try {
      await saveGoal(goal);
      router.replace('/explore');
    } catch (saveError) {
      setError(
        t('onboarding.errors.saveFailed', {
          error:
            saveError instanceof Error
              ? saveError.message
              : t('onboarding.errors.unknownError'),
        }),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.keyboardArea}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, 32) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.languageSwitcher}>
              <LanguageSwitcher />
            </View>
            <ThemedText style={styles.eyebrow}>{t('onboarding.eyebrow')}</ThemedText>
            <ThemedText style={styles.heading}>
              {selectedGoal ? t('onboarding.tellGoal') : t('onboarding.chooseGoal')}
            </ThemedText>
            <ThemedText style={styles.subtitle}>
              {selectedGoal
                ? t('onboarding.goalSubtitle')
                : t('onboarding.chooseSubtitle')}
            </ThemedText>

            {!selectedGoal ? (
              <View style={styles.options}>
                {goalOptions.map((goalType) => (
                  <TouchableOpacity
                    key={goalType}
                    style={styles.goalCard}
                    onPress={() => selectGoal(goalType)}
                    accessibilityRole="button"
                  >
                    <ThemedText style={styles.goalTitle}>
                      {t(`onboarding.goals.${goalType}.title`)}
                    </ThemedText>
                    <ThemedText style={styles.goalDescription}>
                      {t(`onboarding.goals.${goalType}.description`)}
                    </ThemedText>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <View style={styles.form}>
                <TouchableOpacity
                  onPress={() => setSelectedGoal(null)}
                  style={styles.backButton}
                  accessibilityRole="button"
                >
                  <ThemedText style={styles.backText}>{t('onboarding.back')}</ThemedText>
                </TouchableOpacity>
                {fieldsByGoal[selectedGoal].map((field) => {
                  const label = t(`onboarding.fields.${field.key}`);
                  return (
                    <View key={field.key} style={styles.fieldGroup}>
                      <ThemedText style={styles.label}>{label}</ThemedText>
                      {field.options ? (
                        <View style={styles.choices}>
                          {field.options.map((option) => {
                            const isSelected = values[field.key] === option;
                            return (
                              <TouchableOpacity
                                key={option}
                                style={[styles.choice, isSelected && styles.choiceSelected]}
                                onPress={() => updateValue(field.key, option)}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isSelected }}
                              >
                                <ThemedText
                                  style={[styles.choiceText, isSelected && styles.choiceTextSelected]}
                                >
                                  {t(`onboarding.options.${option}`)}
                                </ThemedText>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      ) : (
                        <TextInput
                          style={styles.input}
                          value={values[field.key] ?? ''}
                          onChangeText={(value) => updateValue(field.key, value)}
                          placeholder={label}
                          placeholderTextColor="#777"
                          keyboardType={field.numeric && !field.currency ? 'decimal-pad' : 'default'}
                          autoCapitalize={field.numeric ? 'none' : 'sentences'}
                          autoCorrect={field.currency ? false : undefined}
                        />
                      )}
                    </View>
                  );
                })}

                {error ? <ThemedText style={styles.error}>{error}</ThemedText> : null}
                <TouchableOpacity
                  style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
                  onPress={submitGoal}
                  disabled={isSubmitting || !isGoalLoaded}
                  accessibilityRole="button"
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#000" />
                  ) : (
                    <ThemedText style={styles.submitText}>
                      {t('onboarding.createChallenges')}
                    </ThemedText>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E5E7EB',
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: 20,
  },
  keyboardArea: {
    flex: 1,
  },
  content: {
    paddingTop: 36,
    paddingBottom: 32,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  languageSwitcher: {
    alignSelf: 'flex-end',
    marginBottom: 24,
  },
  eyebrow: {
    color: FitnessColors.orange,
    fontSize: 12,
    letterSpacing: 2,
    fontWeight: 'bold',
  },
  heading: {
    color: FitnessColors.text,
    fontSize: 28,
    lineHeight: 36,
    fontWeight: 'bold',
    marginTop: 8,
  },
  subtitle: {
    color: FitnessColors.secondaryText,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 6,
    marginBottom: 24,
  },
  options: {
    gap: 14,
  },
  goalCard: {
    backgroundColor: FitnessColors.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: FitnessColors.border,
    gap: 8,
    minHeight: 112,
    justifyContent: 'center',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.055,
    shadowRadius: 14,
    elevation: 2,
  },
  goalTitle: {
    color: FitnessColors.text,
    fontSize: 20,
    fontWeight: 'bold',
  },
  goalDescription: {
    color: FitnessColors.secondaryText,
    fontSize: 14,
    lineHeight: 20,
  },
  form: {
    gap: 18,
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  backText: {
    color: FitnessColors.orange,
    fontSize: 14,
    fontWeight: 'bold',
  },
  fieldGroup: {
    gap: 8,
  },
  label: {
    color: FitnessColors.text,
    fontSize: 14,
    fontWeight: 'bold',
  },
  input: {
    backgroundColor: FitnessColors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: FitnessColors.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: FitnessColors.text,
    fontSize: 16,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  choice: {
    backgroundColor: FitnessColors.card,
    borderColor: FitnessColors.border,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  choiceSelected: {
    backgroundColor: '#FFF0E9',
    borderColor: FitnessColors.orange,
  },
  choiceText: {
    color: FitnessColors.secondaryText,
    textTransform: 'capitalize',
    fontSize: 14,
  },
  choiceTextSelected: {
    color: FitnessColors.orange,
    fontWeight: 'bold',
  },
  error: {
    color: FitnessColors.red,
    fontSize: 14,
  },
  submitButton: {
    backgroundColor: FitnessColors.orange,
    borderRadius: 18,
    paddingVertical: 17,
    alignItems: 'center',
    marginTop: 4,
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
});
