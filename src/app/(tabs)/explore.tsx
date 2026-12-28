import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import Avatar2D, { type Avatar2DHandle } from '@/components/Avatar2D';
import { useGoal } from '@/context/goal-context';
import { API_URL } from '@/config';
import i18n from '@/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LanguageSwitcher } from '@/components/language-switcher';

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
  Easy: '#00C896',
  Medium: '#FFA500',
  Hard: '#FF4444',
};
const COMPLETED_COUNT_STORAGE_KEY = '@levelup/completed-challenge-count';
const MAX_CHALLENGE_REQUEST_ATTEMPTS = 3;
const CHALLENGE_RETRY_DELAY_MS = 3000;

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
  const language = i18n.language;
  const currency =
    goal?.type === 'finance' &&
    typeof goal.monthlyIncomeCurrency === 'string'
      ? goal.monthlyIncomeCurrency
      : goal?.type === 'finance' && typeof goal.savingsGoalCurrency === 'string'
        ? goal.savingsGoalCurrency
        : null;
  const avatarRef = useRef<Avatar2DHandle>(null);
  const completedChallengeIds = useRef(new Set<number>());
  const completedCountRef = useRef(0);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const challengeStorageKey = goal
    ? `@levelup/challenges/${encodeURIComponent(JSON.stringify({ goal, language, currency }))}`
    : null;
  const today = new Date().toLocaleDateString(t('challenges.dateLocale'), {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const earnedXp = challenges.reduce(
    (total, challenge) => total + (challenge.done ? challenge.xp : 0),
    0,
  );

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
    if (!challenges.some((challenge) => challenge.id === id && !challenge.done)) return;
    if (completedChallengeIds.current.has(id)) return;

    completedChallengeIds.current.add(id);
    avatarRef.current?.play();
    const nextCompletedCount = completedCountRef.current + 1;
    completedCountRef.current = nextCompletedCount;
    const updatedChallenges = challenges.map((challenge) =>
      challenge.id === id ? { ...challenge, done: true } : challenge,
    );
    setChallenges(updatedChallenges);
    try {
      await Promise.all([
        AsyncStorage.setItem(challengeStorageKey, JSON.stringify(updatedChallenges)),
        AsyncStorage.setItem(
          COMPLETED_COUNT_STORAGE_KEY,
          String(nextCompletedCount),
        ),
      ]);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : t('challenges.errors.saveFailed'),
      );
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>

        <View style={styles.header}>
          <View style={styles.headerLanguageSwitcher}>
            <LanguageSwitcher />
          </View>
          <View style={styles.headerTopRow}>
            <ThemedText style={styles.date}>{today}</ThemedText>
          </View>
          <ThemedText style={styles.heading}>{t('challenges.today')}</ThemedText>
          <View style={styles.xpBar}>
            <ThemedText style={styles.xpText}>
              {t('challenges.earnedToday', { xp: earnedXp })}
            </ThemedText>
          </View>
          <Avatar2D
            ref={avatarRef}
            size={72}
          />
          <TouchableOpacity
            style={[styles.refreshButton, isRefreshing && styles.refreshButtonDisabled]}
            onPress={refreshChallenges}
            disabled={isLoading || isRefreshing || !goal}
            accessibilityRole="button"
          >
            {isRefreshing ? (
              <ActivityIndicator color="#000" />
            ) : (
              <ThemedText style={styles.refreshButtonText}>
                {t('challenges.refresh')}
              </ThemedText>
            )}
          </TouchableOpacity>
          {isRetrying ? (
            <ThemedText style={styles.retryMessage}>
              {t('challenges.serverWaking')}
            </ThemedText>
          ) : null}
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {isLoading ? (
            <ActivityIndicator />
          ) : (
            <>
              {errorMessage ? (
                <ThemedText style={styles.errorMessage}>
                  {t('challenges.loadError', { error: errorMessage })}
                </ThemedText>
              ) : null}
              {challenges.length === 0 ? (
                <ThemedText style={styles.errorMessage}>
                  {t('challenges.none')}
                </ThemedText>
              ) : null}
              {challenges.map((c) => (
              <View
                key={c.id}
                style={[styles.card, c.done === true && styles.cardDone]}
              >
                <View style={styles.cardTop}>
                  <ThemedText style={styles.category}>{c.category}</ThemedText>
                  <ThemedText style={[styles.difficulty, { color: difficultyColor[c.difficulty] }]}>
                    {t(`challenges.difficulty.${c.difficulty.toLowerCase()}`)} · +{c.xp} XP
                  </ThemedText>
                </View>
                <ThemedText
                  style={[styles.cardTitle, c.done === true && styles.textDone]}
                >
                  {c.title}
                </ThemedText>
                <ThemedText style={styles.cardDesc}>{c.description}</ThemedText>
                <TouchableOpacity
                  style={[styles.doneBtn, c.done === true && styles.doneBtnDone]}
                  onPress={() => markChallengeDone(c.id)}
                  disabled={c.done}
                >
                  <ThemedText style={styles.doneBtnText}>
                    {c.done ? t('challenges.done') : t('challenges.markDone')}
                  </ThemedText>
                </TouchableOpacity>
              </View>
              ))}
            </>
          )}
        </ScrollView>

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
    paddingHorizontal: 20,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 8,
    gap: 6,
  },
  headerLanguageSwitcher: {
    alignItems: 'center',
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  date: {
    fontSize: 12,
    color: '#888',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  heading: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
  },
  xpBar: {
    backgroundColor: '#111130',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#00C896',
    alignSelf: 'flex-start',
  },
  xpText: {
    color: '#00C896',
    fontSize: 13,
    fontWeight: 'bold',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 96,
  },
  errorMessage: {
    color: '#FF8A8A',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  retryMessage: {
    color: '#FFA500',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  refreshButton: {
    backgroundColor: '#00C896',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  refreshButtonDisabled: {
    opacity: 0.6,
  },
  refreshButtonText: {
    color: '#000',
    fontWeight: 'bold',
  },
  card: {
    flexDirection: 'column',
    alignSelf: 'stretch',
    backgroundColor: '#111130',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#222244',
    gap: 8,
  },
  cardDone: {
    opacity: 0.5,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  category: {
    fontSize: 11,
    color: '#888',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  difficulty: {
    fontSize: 11,
    fontWeight: 'bold',
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  textDone: {
    textDecorationLine: 'line-through',
  },
  cardDesc: {
    fontSize: 14,
    color: '#aaa',
    lineHeight: 20,
  },
  doneBtn: {
    alignSelf: 'stretch',
    backgroundColor: '#00C896',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  doneBtnDone: {
    backgroundColor: '#222244',
  },
  doneBtnText: {
    color: '#000',
    fontWeight: 'bold',
    fontSize: 14,
  },
});