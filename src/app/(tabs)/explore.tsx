import { ThemedText } from '@/components/themed-text';
import { FitnessBackground } from '@/components/fitness-background';
import { FitnessCard, GradientButton, ProgressBar, ProgressRing } from '@/components/fitness-ui';
import { WelcomeCharacter } from '@/components/welcome-character';
import type { WelcomeCharacterHandle } from '@/components/welcome-character.types';
import { FitnessColors } from '@/constants/fitness';
import { useGoal } from '@/context/goal-context';
import { API_URL } from '@/config';
import i18n from '@/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LanguageSwitcher } from '@/components/language-switcher';
import {
  getCurrentActivityStreak,
  getLocalDateKey,
  loadDailyActivity,
  recordChallengeCompletion,
  type DailyActivity,
} from '@/utils/activity-storage';

type Challenge = {
  id: number;
  category: string;
  title: string;
  description: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  xp: number;
  done: boolean;
};

const difficultyColor: Record<string, string> = {
  Easy: FitnessColors.green,
  Medium: FitnessColors.yellow,
  Hard: FitnessColors.red,
};
const COMPLETED_COUNT_STORAGE_KEY = '@levelup/completed-challenge-count';
const MAX_CHALLENGE_REQUEST_ATTEMPTS = 3;
const CHALLENGE_RETRY_DELAY_MS = 3000;
const XP_ANIMATION_DURATION_MS = 3000;
const CATEGORY_COLORS: Record<string, string> = {
  Reading: FitnessColors.blue,
  Finance: FitnessColors.green,
  Health: FitnessColors.orange,
  Productivity: FitnessColors.purple,
};
const CATEGORY_KEYS = ['Reading', 'Finance', 'Health', 'Productivity'] as const;

class ChallengeNetworkError extends Error {}

function isNetworkError(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    (error instanceof Error &&
      /^(failed to fetch|network request failed|networkerror when attempting to fetch resource\.)$/i.test(
        error.message,
      ))
  );
}

function isChallenge(value: unknown): value is Challenge {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const challenge = value as Record<string, unknown>;
  return (
    typeof challenge.id === 'number' &&
    typeof challenge.category === 'string' &&
    typeof challenge.title === 'string' &&
    typeof challenge.description === 'string' &&
    ['Easy', 'Medium', 'Hard'].includes(String(challenge.difficulty)) &&
    typeof challenge.xp === 'number' &&
    typeof challenge.done === 'boolean'
  );
}

async function generateChallenges(
  goal: object,
  language: string,
  currency: string | null,
  onRetry?: () => void,
): Promise<Challenge[]> {
  let response: Response | undefined;
  for (let attempt = 1; attempt <= MAX_CHALLENGE_REQUEST_ATTEMPTS; attempt += 1) {
    try {
      response = await fetch(`${API_URL}/api/challenges`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ goal, language, currency }),
      });
      break;
    } catch (error) {
      if (!isNetworkError(error)) {
        throw error;
      }
      if (attempt === MAX_CHALLENGE_REQUEST_ATTEMPTS) {
        throw new ChallengeNetworkError();
      }
      onRetry?.();
      await new Promise((resolve) => setTimeout(resolve, CHALLENGE_RETRY_DELAY_MS));
    }
  }

  if (!response) {
    throw new Error('The challenge request did not return a response.');
  }

  if (!response.ok) {
    throw new Error(`Challenge request failed with status ${response.status}.`);
  }

  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isChallenge)) {
    throw new Error('The challenge response has an invalid format.');
  }
  return data;
}

export default function ChallengesScreen() {
  const { goal, isGoalLoaded, persistenceError } = useGoal();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isWide = width >= 900;
  const language = i18n.language;
  const currency =
    goal?.type === 'finance' &&
    typeof goal.monthlyIncomeCurrency === 'string'
      ? goal.monthlyIncomeCurrency
      : goal?.type === 'finance' && typeof goal.savingsGoalCurrency === 'string'
        ? goal.savingsGoalCurrency
        : null;
  const completedChallengeIds = useRef(new Set<number>());
  const completedCountRef = useRef(0);
  const avatarAnimationTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avatarAnimationRef = useRef<WelcomeCharacterHandle | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activityEntries, setActivityEntries] = useState<DailyActivity[]>([]);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [completedChallengeCount, setCompletedChallengeCount] = useState(0);
  const challengeStorageKey = goal
    ? `@levelup/challenges/${encodeURIComponent(JSON.stringify({ goal, language, currency }))}`
    : null;
  const today = new Date().toLocaleDateString(t('challenges.dateLocale'), {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const cachedEarnedXp = challenges.reduce(
    (total, challenge) => total + (challenge.done ? challenge.xp : 0),
    0,
  );
  const todayKey = getLocalDateKey();
  const todayActivity = activityEntries.find((entry) => entry.date === todayKey);
  const earnedXp = Math.max(todayActivity?.xp ?? 0, cachedEarnedXp);
  const totalXp = Math.max(
    activityEntries.reduce((total, entry) => total + entry.xp, 0),
    cachedEarnedXp,
  );
  const currentLevel = Math.floor(totalXp / 500) + 1;
  const levelProgress = (totalXp % 500) / 500;
  const currentStreak = getCurrentActivityStreak(activityEntries);
  const categoryProgress = CATEGORY_KEYS.map((category) => {
    const categoryChallenges = challenges.filter((challenge) => challenge.category === category);
    const completeCount = categoryChallenges.filter((challenge) => challenge.done).length;
    return {
      category,
      count: categoryChallenges.length,
      progress: categoryChallenges.length === 0 ? 0 : completeCount / categoryChallenges.length,
    };
  });
  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const completedDates = new Set(
    activityEntries.filter((entry) => entry.completions > 0).map((entry) => entry.date),
  );
  const weekDays = Array.from({ length: 7 }, (_value, index) => {
    const date = new Date(weekStart);
    date.setDate(weekStart.getDate() + index);
    return {
      date,
      key: getLocalDateKey(date),
      label: date.toLocaleDateString(t('challenges.dateLocale'), { weekday: 'short' }),
      day: date.getDate(),
    };
  });

  useEffect(
    () => () => {
      if (avatarAnimationTimeout.current !== null) {
        clearTimeout(avatarAnimationTimeout.current);
      }
    },
    [],
  );

  useEffect(() => {
    let isActive = true;
    void loadDailyActivity()
      .then((entries) => {
        if (isActive) {
          setActivityEntries(entries);
          setActivityError(null);
        }
      })
      .catch((error: unknown) => {
        if (isActive) {
          setActivityError(
            error instanceof Error ? error.message : t('activity.historyLoadError'),
          );
        }
      });

    return () => {
      isActive = false;
    };
  }, [t]);

  useEffect(() => {
    let isActive = true;

    if (!isGoalLoaded) {
      return () => {
        isActive = false;
      };
    }

    if (!goal) {
      router.replace('/onboarding');
      return () => {
        isActive = false;
      };
    }
    const selectedGoal = goal;

    async function loadChallenges() {
      try {
        if (persistenceError) {
          throw new Error(persistenceError);
        }

        const [cached, storedCompletedCount] = await Promise.all([
          AsyncStorage.getItem(challengeStorageKey!),
          AsyncStorage.getItem(COMPLETED_COUNT_STORAGE_KEY),
        ]);
        let data: Challenge[];
        if (cached !== null) {
          const parsed: unknown = JSON.parse(cached);
          if (!Array.isArray(parsed) || !parsed.every(isChallenge)) {
            throw new Error('Saved challenges have an invalid format.');
          }
          data = parsed;
        } else {
          data = await generateChallenges(selectedGoal, language, currency, () => {
            if (isActive) {
              setIsRetrying(true);
            }
          });
          if (isActive) {
            setChallenges(data);
          }
          await AsyncStorage.setItem(challengeStorageKey!, JSON.stringify(data));
        }

        const parsedCompletedCount =
          storedCompletedCount === null ? 0 : Number(storedCompletedCount);
        if (
          !Number.isSafeInteger(parsedCompletedCount) ||
          parsedCompletedCount < 0
        ) {
          throw new Error('Saved challenge progress has an invalid format.');
        }
        const savedDoneCount = data.filter((challenge) => challenge.done).length;
        const nextCompletedCount = Math.max(parsedCompletedCount, savedDoneCount);
        completedCountRef.current = nextCompletedCount;
        if (isActive) {
          setCompletedChallengeCount(nextCompletedCount);
        }
        completedChallengeIds.current = new Set(
          data.filter((challenge) => challenge.done).map((challenge) => challenge.id),
        );
        if (nextCompletedCount !== parsedCompletedCount) {
          await AsyncStorage.setItem(
            COMPLETED_COUNT_STORAGE_KEY,
            String(nextCompletedCount),
          );
        }

        if (isActive) {
          setErrorMessage(null);
          setChallenges(data);
        }
      } catch (error) {
        if (isActive) {
          setErrorMessage(
            error instanceof ChallengeNetworkError
              ? t('challenges.errors.connectionFailed')
              : error instanceof Error
                ? error.message
                : t('challenges.errors.loadFailed'),
          );
        }
      } finally {
        if (isActive) {
          setIsRetrying(false);
          setIsLoading(false);
        }
      }
    }

    void loadChallenges();

    return () => {
      isActive = false;
    };
  }, [goal, isGoalLoaded, persistenceError, challengeStorageKey, language, currency, t]);

  async function refreshChallenges() {
    if (!goal || !challengeStorageKey) return;

    setIsRefreshing(true);
    setErrorMessage(null);
    try {
      const nextChallenges = await generateChallenges(goal, language, currency, () => {
        setIsRetrying(true);
      });
      setChallenges(nextChallenges);
      await AsyncStorage.setItem(challengeStorageKey, JSON.stringify(nextChallenges));
    } catch (error) {
      setErrorMessage(
        error instanceof ChallengeNetworkError
          ? t('challenges.errors.connectionFailed')
          : error instanceof Error
            ? error.message
            : t('challenges.errors.refreshFailed'),
      );
    } finally {
      setIsRetrying(false);
      setIsRefreshing(false);
    }
  }

  async function markChallengeDone(id: number) {
    if (!challengeStorageKey) return;
    const selectedChallenge = challenges.find(
      (challenge) => challenge.id === id && !challenge.done,
    );
    if (!selectedChallenge) return;
    if (completedChallengeIds.current.has(id)) return;

    completedChallengeIds.current.add(id);
    const nextCompletedCount = completedCountRef.current + 1;
    completedCountRef.current = nextCompletedCount;
    setCompletedChallengeCount(nextCompletedCount);
    const updatedChallenges = challenges.map((challenge) =>
      challenge.id === id ? { ...challenge, done: true } : challenge,
    );
    setChallenges(updatedChallenges);
    try {
      await recordChallengeCompletion(selectedChallenge.xp);
      if (avatarAnimationTimeout.current !== null) {
        clearTimeout(avatarAnimationTimeout.current);
      }
      avatarAnimationRef.current?.play();
      avatarAnimationTimeout.current = setTimeout(() => {
        avatarAnimationTimeout.current = null;
        avatarAnimationRef.current?.pause();
      }, XP_ANIMATION_DURATION_MS);
      await Promise.all([
        AsyncStorage.setItem(challengeStorageKey, JSON.stringify(updatedChallenges)),
        AsyncStorage.setItem(
          COMPLETED_COUNT_STORAGE_KEY,
          String(nextCompletedCount),
        ),
      ]);
      setActivityEntries(await loadDailyActivity());
      setActivityError(null);
    } catch (error) {
      if (error instanceof Error && error.message.includes('activity history')) {
        setActivityError(error.message);
      }
      setErrorMessage(
        error instanceof Error ? error.message : t('challenges.errors.saveFailed'),
      );
    }
  }

  return (
    <FitnessBackground style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <View style={styles.utilityRow}>
              <ThemedText style={styles.date}>{today}</ThemedText>
              <LanguageSwitcher />
            </View>
            <View style={styles.greetingRow}>
              <View style={styles.greetingCopy}>
                <ThemedText style={styles.heading}>
                  {t('dashboard.greeting', { name: t('dashboard.fallbackName') })}
                </ThemedText>
                <ThemedText style={styles.subtitle}>{t('dashboard.feelToday')}</ThemedText>
              </View>
              <View style={styles.avatar}>
                <WelcomeCharacter
                  ref={avatarAnimationRef}
                  size={66}
                  autoPlay={false}
                  loop={false}
                />
              </View>
            </View>

            <View style={[styles.columns, isWide && styles.columnsWide]}>
              <View style={[styles.column, isWide && styles.columnWide]}>
                <FitnessCard>
                  <View style={styles.sectionTitleRow}>
                    <ThemedText style={styles.sectionTitle}>{t('dashboard.week')}</ThemedText>
                    <ThemedText style={styles.weekSummary}>
                      {t('dashboard.weeklyProgress', {
                        count: activityEntries.filter((entry) => completedDates.has(entry.date)).length,
                      })}
                    </ThemedText>
                  </View>
                  <View style={styles.weekRow}>
                    {weekDays.map((day) => {
                      const completed = completedDates.has(day.key);
                      const isToday = day.key === todayKey;
                      return (
                        <View key={day.key} style={styles.weekDay}>
                          <ThemedText style={styles.weekdayLabel}>{day.label}</ThemedText>
                          <View
                            style={[
                              styles.dayCircle,
                              completed && styles.dayCircleDone,
                              isToday && styles.dayCircleToday,
                            ]}
                          >
                            <ThemedText
                              style={[
                                styles.dayNumber,
                                completed && styles.dayNumberDone,
                                isToday && !completed && styles.dayNumberToday,
                              ]}
                            >
                              {day.day}
                            </ThemedText>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </FitnessCard>

                <View style={styles.xpCard}>
                  <View style={styles.xpCopy}>
                    <ThemedText style={styles.xpEyebrow}>{t('dashboard.todayXp')}</ThemedText>
                    <ThemedText style={styles.xpValue}>{earnedXp}</ThemedText>
                    <ThemedText style={styles.xpCaption}>{t('dashboard.xpGoal')}</ThemedText>
                  </View>
                  <ProgressRing progress={Math.min(earnedXp / 100, 1)}>
                    <Text style={styles.ringPercent}>
                      {Math.min(Math.round((earnedXp / 100) * 100), 100)}%
                    </Text>
                  </ProgressRing>
                </View>

                <FitnessCard>
                  <ThemedText style={styles.sectionTitle}>{t('dashboard.categories')}</ThemedText>
                  <View style={styles.categoryList}>
                    {categoryProgress.map((item) => (
                      <View key={item.category} style={styles.categoryItem}>
                        <View style={styles.categoryLabelRow}>
                          <View style={styles.categoryNameWrap}>
                            <View
                              style={[
                                styles.categoryDot,
                                { backgroundColor: CATEGORY_COLORS[item.category] },
                              ]}
                            />
                            <ThemedText style={styles.categoryName}>
                              {t(`dashboard.categoryNames.${item.category.toLowerCase()}`)}
                            </ThemedText>
                          </View>
                          <ThemedText style={styles.categoryCount}>
                            {item.count === 0
                              ? t('dashboard.noCategoryChallenges')
                              : `${Math.round(item.progress * 100)}%`}
                          </ThemedText>
                        </View>
                        <ProgressBar progress={item.progress} color={CATEGORY_COLORS[item.category]} />
                      </View>
                    ))}
                  </View>
                </FitnessCard>
              </View>

              <View style={[styles.column, isWide && styles.columnWide]}>
                <View style={styles.statsRow}>
                  <View style={styles.blueCard}>
                    <ThemedText style={styles.blueCardLabel}>
                      {t('dashboard.completedChallenges')}
                    </ThemedText>
                    <ThemedText style={styles.blueCardValue}>{completedChallengeCount}</ThemedText>
                    <ThemedText style={styles.blueCardFootnote}>
                      {t('dashboard.currentStreak', { count: currentStreak })}
                    </ThemedText>
                  </View>
                  <FitnessCard style={styles.levelCard}>
                    <ThemedText style={styles.levelLabel}>{t('dashboard.level')}</ThemedText>
                    <ThemedText style={styles.levelValue}>{currentLevel}</ThemedText>
                    <ProgressBar progress={levelProgress} color={FitnessColors.purple} />
                    <ThemedText style={styles.levelCaption}>
                      {t('dashboard.xpToNextLevel', { xp: 500 - (totalXp % 500) })}
                    </ThemedText>
                  </FitnessCard>
                </View>

                <GradientButton
                  label={`🔄 ${t('challenges.refresh')}`}
                  onPress={() => void refreshChallenges()}
                  disabled={isLoading || isRefreshing || !goal}
                  loading={isRefreshing}
                />
                {isRetrying ? (
                  <View style={styles.retryBox}>
                    <ActivityIndicator size="small" color={FitnessColors.orange} />
                    <ThemedText style={styles.retryMessage}>
                      {t('challenges.serverWaking')}
                    </ThemedText>
                  </View>
                ) : null}
                <Pressable
                  onPress={() => router.push('/activity')}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.activityLink, pressed && styles.pressed]}
                >
                  <ThemedText style={styles.activityLinkText}>{t('dashboard.viewActivity')}</ThemedText>
                  <ThemedText style={styles.activityLinkArrow}>›</ThemedText>
                </Pressable>

                {errorMessage ? (
                  <FitnessCard style={styles.errorCard}>
                    <ThemedText style={styles.errorMessage}>
                      {t('challenges.loadError', { error: errorMessage })}
                    </ThemedText>
                  </FitnessCard>
                ) : null}
                {activityError ? (
                  <ThemedText style={styles.activityError}>
                    {t('activity.historyLoadError')}
                  </ThemedText>
                ) : null}

                <View style={styles.challengeHeading}>
                  <ThemedText style={styles.sectionTitle}>{t('challenges.today')}</ThemedText>
                  <ThemedText style={styles.challengeCount}>{challenges.length}</ThemedText>
                </View>
                {isLoading ? (
                  <FitnessCard style={styles.loadingCard}>
                    <ActivityIndicator color={FitnessColors.orange} />
                  </FitnessCard>
                ) : challenges.length === 0 ? (
                  <FitnessCard>
                    <ThemedText style={styles.emptyState}>{t('challenges.none')}</ThemedText>
                  </FitnessCard>
                ) : (
                  challenges.map((challenge) => {
                    const categoryColor =
                      CATEGORY_COLORS[challenge.category] ?? FitnessColors.blue;
                    return (
                      <FitnessCard
                        key={challenge.id}
                        style={[
                          styles.challengeCard,
                          challenge.done && styles.challengeCardDone,
                        ]}
                      >
                        <View
                          style={[styles.categoryStripe, { backgroundColor: categoryColor }]}
                        />
                        <View style={styles.challengeCardInner}>
                          <View style={styles.challengeMeta}>
                            <ThemedText style={styles.challengeCategory}>
                              {challenge.category}
                            </ThemedText>
                            <ThemedText
                              style={[
                                styles.difficultyBadge,
                                {
                                  color: difficultyColor[challenge.difficulty],
                                  backgroundColor:
                                    challenge.difficulty === 'Easy'
                                      ? '#EAF8EE'
                                      : challenge.difficulty === 'Medium'
                                        ? '#FFF8E1'
                                        : '#FEECEC',
                                },
                              ]}
                            >
                              {t(`challenges.difficulty.${challenge.difficulty.toLowerCase()}`)}
                            </ThemedText>
                          </View>
                          <ThemedText
                            style={[
                              styles.cardTitle,
                              challenge.done && styles.textDone,
                            ]}
                          >
                            {challenge.title}
                          </ThemedText>
                          <ThemedText style={styles.cardDesc}>{challenge.description}</ThemedText>
                          <View style={styles.challengeFooter}>
                            <ThemedText style={styles.xpBadge}>⚡ +{challenge.xp} XP</ThemedText>
                            {challenge.done ? (
                              <ThemedText style={styles.completedBadge}>
                                {t('challenges.done')}
                              </ThemedText>
                            ) : null}
                          </View>
                          <GradientButton
                            label={
                              challenge.done
                                ? t('challenges.done')
                                : t('challenges.markDone')
                            }
                            onPress={() => void markChallengeDone(challenge.id)}
                            disabled={challenge.done}
                          />
                        </View>
                      </FitnessCard>
                    );
                  })
                )}
              </View>
            </View>
          </View>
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
    paddingHorizontal: 18,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 40,
  },
  content: {
    width: '100%',
    maxWidth: 1200,
    alignSelf: 'center',
    gap: 18,
    paddingTop: 12,
  },
  utilityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  date: {
    fontSize: 12,
    color: FitnessColors.secondaryText,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  greetingCopy: {
    flex: 1,
    gap: 4,
  },
  heading: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    color: FitnessColors.text,
  },
  subtitle: {
    fontSize: 15,
    color: FitnessColors.secondaryText,
  },
  avatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#FFF0E9',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  columns: {
    gap: 16,
  },
  columnsWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  column: {
    gap: 16,
  },
  columnWide: {
    flex: 1,
    minWidth: 0,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: FitnessColors.text,
  },
  weekSummary: {
    fontSize: 12,
    color: FitnessColors.secondaryText,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  weekDay: {
    alignItems: 'center',
    gap: 8,
  },
  weekdayLabel: {
    fontSize: 11,
    color: FitnessColors.secondaryText,
    textTransform: 'capitalize',
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F3F7',
  },
  dayCircleDone: {
    backgroundColor: FitnessColors.orange,
  },
  dayCircleToday: {
    borderWidth: 1.5,
    borderColor: FitnessColors.orange,
  },
  dayNumber: {
    color: FitnessColors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  dayNumberDone: {
    color: '#FFFFFF',
  },
  dayNumberToday: {
    color: FitnessColors.orange,
  },
  xpCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 24,
    padding: 22,
    backgroundColor: FitnessColors.orange,
    minHeight: 158,
    shadowColor: FitnessColors.orange,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 4,
  },
  xpCopy: {
    gap: 6,
  },
  xpEyebrow: {
    fontSize: 14,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.9)',
  },
  xpValue: {
    fontSize: 44,
    lineHeight: 50,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  xpCaption: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
  },
  ringPercent: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  categoryList: {
    gap: 16,
    marginTop: 18,
  },
  categoryItem: {
    gap: 8,
  },
  categoryLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  categoryDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '600',
    color: FitnessColors.text,
  },
  categoryCount: {
    fontSize: 12,
    color: FitnessColors.secondaryText,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  blueCard: {
    flex: 1,
    minHeight: 150,
    borderRadius: 24,
    padding: 18,
    backgroundColor: FitnessColors.blue,
    justifyContent: 'space-between',
  },
  blueCardLabel: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 13,
    fontWeight: '600',
  },
  blueCardValue: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
  },
  blueCardFootnote: {
    color: '#FFFFFF',
    fontSize: 12,
  },
  levelCard: {
    flex: 1,
    minHeight: 150,
    padding: 18,
    justifyContent: 'space-between',
    backgroundColor: '#EFF1F5',
    borderColor: '#EFF1F5',
  },
  levelLabel: {
    color: FitnessColors.secondaryText,
    fontSize: 13,
    fontWeight: '600',
  },
  levelValue: {
    color: FitnessColors.text,
    fontSize: 34,
    fontWeight: '900',
  },
  levelCaption: {
    color: FitnessColors.secondaryText,
    fontSize: 10,
  },
  retryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#FFF4E8',
  },
  retryMessage: {
    color: '#B54708',
    fontSize: 13,
    flexShrink: 1,
  },
  activityLink: {
    backgroundColor: FitnessColors.card,
    borderWidth: 1,
    borderColor: FitnessColors.border,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activityLinkText: {
    color: FitnessColors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  activityLinkArrow: {
    color: FitnessColors.orange,
    fontSize: 24,
    lineHeight: 24,
  },
  pressed: {
    transform: [{ scale: 0.99 }],
    opacity: 0.9,
  },
  errorCard: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  errorMessage: {
    color: FitnessColors.red,
    fontSize: 14,
    lineHeight: 20,
  },
  activityError: {
    color: FitnessColors.red,
    fontSize: 12,
  },
  challengeHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  challengeCount: {
    minWidth: 27,
    paddingHorizontal: 7,
    paddingVertical: 3,
    overflow: 'hidden',
    borderRadius: 14,
    color: FitnessColors.orange,
    backgroundColor: '#FFF0E9',
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
  },
  loadingCard: {
    alignItems: 'center',
    paddingVertical: 34,
  },
  emptyState: {
    color: FitnessColors.secondaryText,
    lineHeight: 22,
  },
  challengeCard: {
    position: 'relative',
    padding: 0,
    overflow: 'hidden',
  },
  challengeCardDone: {
    opacity: 0.72,
  },
  categoryStripe: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 6,
  },
  challengeCardInner: {
    padding: 18,
    paddingLeft: 22,
    gap: 12,
  },
  challengeMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  challengeCategory: {
    color: FitnessColors.secondaryText,
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  difficultyBadge: {
    overflow: 'hidden',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: '800',
  },
  cardTitle: {
    color: FitnessColors.text,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
  },
  textDone: {
    textDecorationLine: 'line-through',
  },
  cardDesc: {
    color: FitnessColors.secondaryText,
    fontSize: 14,
    lineHeight: 20,
  },
  challengeFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  xpBadge: {
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#FFF7E6',
    color: '#B45309',
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontWeight: '800',
  },
  completedBadge: {
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#EAF8EE',
    color: FitnessColors.green,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontWeight: '800',
  },
});