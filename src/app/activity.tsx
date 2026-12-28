import { FitnessCard, GradientButton, ProgressBar } from '@/components/fitness-ui';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FitnessColors } from '@/constants/fitness';
import { useGoal } from '@/context/goal-context';
import i18n from '@/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getCurrentActivityStreak,
  getLocalDateKey,
  loadDailyActivity,
  type DailyActivity,
} from '@/utils/activity-storage';
import { getCurrentActiveUsageMs, loadStoredActiveUsageMs } from '@/utils/app-usage';

type StoredChallenge = {
  id: number;
  category: string;
  title: string;
  description: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  xp: number;
  done: boolean;
};

const COMPLETED_COUNT_STORAGE_KEY = '@levelup/completed-challenge-count';
const CATEGORY_COLORS: Record<string, string> = {
  Reading: FitnessColors.blue,
  Finance: FitnessColors.green,
  Health: FitnessColors.orange,
  Productivity: FitnessColors.purple,
};

function isStoredChallenge(value: unknown): value is StoredChallenge {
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

function formatDuration(milliseconds: number, t: TFunction) {
  const totalMinutes = Math.floor(milliseconds / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0
    ? t('activity.durationHoursMinutes', { hours, minutes })
    : t('activity.durationMinutes', { minutes });
}

export default function ActivityScreen() {
  const { goal } = useGoal();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const language = i18n.language;
  const currency =
    goal?.type === 'finance' &&
    typeof goal.monthlyIncomeCurrency === 'string'
      ? goal.monthlyIncomeCurrency
      : goal?.type === 'finance' && typeof goal.savingsGoalCurrency === 'string'
        ? goal.savingsGoalCurrency
        : null;
  const challengeStorageKey = goal
    ? `@levelup/challenges/${encodeURIComponent(JSON.stringify({ goal, language, currency }))}`
    : null;
  const [activities, setActivities] = useState<DailyActivity[]>([]);
  const [challenges, setChallenges] = useState<StoredChallenge[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [appTimeMs, setAppTimeMs] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    async function loadActivity() {
      try {
        const [dailyEntries, rawChallenges, rawCompletedCount, storedAppTime] =
          await Promise.all([
            loadDailyActivity(),
            challengeStorageKey
              ? AsyncStorage.getItem(challengeStorageKey)
              : Promise.resolve(null),
            AsyncStorage.getItem(COMPLETED_COUNT_STORAGE_KEY),
            loadStoredActiveUsageMs(),
          ]);

        const parsedChallenges: unknown =
          rawChallenges === null ? [] : JSON.parse(rawChallenges);
        if (
          !Array.isArray(parsedChallenges) ||
          !parsedChallenges.every(isStoredChallenge)
        ) {
          throw new Error('Saved challenges have an invalid format.');
        }
        const parsedCompletedCount =
          rawCompletedCount === null ? 0 : Number(rawCompletedCount);
        if (
          !Number.isSafeInteger(parsedCompletedCount) ||
          parsedCompletedCount < 0
        ) {
          throw new Error('Saved challenge progress has an invalid format.');
        }

        if (isActive) {
          setActivities(dailyEntries);
          setChallenges(parsedChallenges);
          setCompletedCount(parsedCompletedCount);
          setAppTimeMs(storedAppTime + getCurrentActiveUsageMs());
          setErrorMessage(null);
        }
      } catch (error) {
        if (isActive) {
          setErrorMessage(
            error instanceof Error ? error.message : t('activity.historyLoadError'),
          );
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    void loadActivity();
    const timer = setInterval(() => {
      void loadActivity();
    }, 30000);

    return () => {
      isActive = false;
      clearInterval(timer);
    };
  }, [challengeStorageKey, t]);

  const todayKey = getLocalDateKey();
  const todayXp = activities.find((entry) => entry.date === todayKey)?.xp ?? 0;
  const cachedCompletedXp = challenges.reduce(
    (total, challenge) => total + (challenge.done ? challenge.xp : 0),
    0,
  );
  const totalXp = Math.max(
    activities.reduce((total, entry) => total + entry.xp, 0),
    cachedCompletedXp,
  );
  const displayedTodayXp = Math.max(todayXp, cachedCompletedXp);
  const level = Math.floor(totalXp / 500) + 1;
  const streak = getCurrentActivityStreak(activities);
  const chartDays = Array.from({ length: 7 }, (_value, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const key = getLocalDateKey(date);
    return {
      key,
      label: date.toLocaleDateString(t('challenges.dateLocale'), { weekday: 'short' }),
      xp: activities.find((entry) => entry.date === key)?.xp ?? 0,
    };
  });
  const recentChallenges = challenges.slice(-4).reverse();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.content, isWide && styles.contentWide]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.back()}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <ThemedText style={styles.backArrow}>‹</ThemedText>
              <ThemedText style={styles.backLabel}>{t('activity.back')}</ThemedText>
            </Pressable>
            <View style={styles.titleBlock}>
              <ThemedText style={styles.eyebrow}>{t('activity.eyebrow')}</ThemedText>
              <ThemedText style={styles.title}>{t('activity.title')}</ThemedText>
            </View>

            {errorMessage ? (
              <FitnessCard style={styles.errorCard}>
                <ThemedText style={styles.errorText}>
                  {t('activity.historyLoadError')}
                </ThemedText>
              </FitnessCard>
            ) : null}

            <View style={[styles.metricRow, isWide && styles.metricRowWide]}>
              <FitnessCard style={styles.metricCard}>
                <ThemedText style={styles.metricLabel}>{t('activity.totalXp')}</ThemedText>
                <ThemedText style={styles.metricValue}>{totalXp}</ThemedText>
                <ThemedText style={styles.metricCaption}>{t('activity.xpCaption')}</ThemedText>
              </FitnessCard>
              <FitnessCard style={styles.metricCard}>
                <ThemedText style={styles.metricLabel}>{t('activity.timeInApp')}</ThemedText>
                <ThemedText style={styles.metricValue}>
                  {formatDuration(appTimeMs, t)}
                </ThemedText>
                <ThemedText style={styles.metricCaption}>{t('activity.activeTimeCaption')}</ThemedText>
              </FitnessCard>
            </View>

            <FitnessCard>
              <View style={styles.chartTitleRow}>
                <ThemedText style={styles.sectionTitle}>{t('activity.xpByDay')}</ThemedText>
                <ThemedText style={styles.chartUnit}>{t('activity.xpUnit')}</ThemedText>
              </View>
              <ActivityWaveChart days={chartDays} emptyLabel={t('activity.noChartData')} />
            </FitnessCard>

            <View style={styles.orangeSummary}>
              <MetricSummary
                label={t('dashboard.todayXp')}
                value={String(displayedTodayXp)}
              />
              <View style={styles.summaryDivider} />
              <MetricSummary
                label={t('dashboard.streak')}
                value={String(streak)}
              />
              <View style={styles.summaryDivider} />
              <MetricSummary
                label={t('dashboard.level')}
                value={String(level)}
              />
            </View>

            <View style={styles.recentHeading}>
              <ThemedText style={styles.sectionTitle}>{t('activity.recentChallenges')}</ThemedText>
              <ThemedText style={styles.recentCount}>{completedCount}</ThemedText>
            </View>

            {isLoading ? (
              <FitnessCard style={styles.loadingCard}>
                <ActivityIndicator color={FitnessColors.orange} />
              </FitnessCard>
            ) : recentChallenges.length === 0 ? (
              <FitnessCard>
                <ThemedText style={styles.emptyState}>{t('activity.noRecentChallenges')}</ThemedText>
              </FitnessCard>
            ) : (
              recentChallenges.map((challenge) => (
                <FitnessCard key={challenge.id} style={styles.recentCard}>
                  <View style={styles.recentCardTop}>
                    <View style={styles.recentCopy}>
                      <ThemedText style={styles.recentTitle}>{challenge.title}</ThemedText>
                      <ThemedText style={styles.recentCategory}>
                        {challenge.category} · ⚡ {challenge.xp} XP
                      </ThemedText>
                    </View>
                    <ThemedText style={styles.recentStatus}>
                      {challenge.done ? t('challenges.done') : t('activity.inProgress')}
                    </ThemedText>
                  </View>
                  <ProgressBar
                    progress={challenge.done ? 1 : 0}
                    color={CATEGORY_COLORS[challenge.category] ?? FitnessColors.blue}
                  />
                  <GradientButton
                    label={challenge.done ? t('challenges.done') : t('activity.playChallenge')}
                    onPress={() => router.push('/explore')}
                    disabled={challenge.done}
                  />
                </FitnessCard>
              ))
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryMetric}>
      <ThemedText style={styles.summaryValue}>{value}</ThemedText>
      <ThemedText style={styles.summaryLabel}>{label}</ThemedText>
    </View>
  );
}

type ChartDay = {
  key: string;
  label: string;
  xp: number;
};

function ActivityWaveChart({
  days,
  emptyLabel,
}: {
  days: ChartDay[];
  emptyLabel: string;
}) {
  const [chartWidth, setChartWidth] = useState(0);
  const baseline = 126;
  const maximum = Math.max(1, ...days.map((day) => day.xp));
  const points =
    chartWidth > 0
      ? days.map((day, index) => ({
          x: (chartWidth / Math.max(1, days.length - 1)) * index,
          y: baseline - (day.xp / maximum) * 86,
        }))
      : [];

  function onChartLayout(event: LayoutChangeEvent) {
    setChartWidth(event.nativeEvent.layout.width);
  }

  return (
    <View style={styles.chart} onLayout={onChartLayout}>
      {points.map((point, index) => {
        const stepWidth = chartWidth / Math.max(1, days.length - 1);
        return (
          <View
            key={`area-${days[index].key}`}
            pointerEvents="none"
            style={[
              styles.chartArea,
              {
                left: point.x,
                top: point.y,
                width: stepWidth,
                height: Math.max(0, baseline - point.y),
              },
            ]}
          />
        );
      })}
      {points.slice(0, -1).map((point, index) => {
        const nextPoint = points[index + 1];
        const dx = nextPoint.x - point.x;
        const dy = nextPoint.y - point.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const angle = `${(Math.atan2(dy, dx) * 180) / Math.PI}deg`;
        return (
          <View
            key={`line-${days[index].key}`}
            pointerEvents="none"
            style={[
              styles.chartLine,
              {
                left: (point.x + nextPoint.x) / 2 - length / 2,
                top: (point.y + nextPoint.y) / 2 - 1.5,
                width: length,
                transform: [{ rotate: angle }],
              },
            ]}
          />
        );
      })}
      {points.map((point, index) => (
        <View
          key={`point-${days[index].key}`}
          pointerEvents="none"
          style={[styles.chartPoint, { left: point.x - 5, top: point.y - 5 }]}
        />
      ))}
      <View style={styles.chartLabels}>
        {days.map((day) => (
          <ThemedText key={day.key} style={styles.chartLabel}>
            {day.label}
          </ThemedText>
        ))}
      </View>
      {days.every((day) => day.xp === 0) ? (
        <ThemedText style={styles.chartEmpty}>{emptyLabel}</ThemedText>
      ) : null}
      <View pointerEvents="none" style={[styles.chartBaseline, { top: baseline }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: FitnessColors.background,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: 18,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 36,
  },
  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    gap: 16,
    paddingTop: 12,
  },
  contentWide: {
    maxWidth: 1000,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingVertical: 5,
  },
  backArrow: {
    color: FitnessColors.orange,
    fontSize: 28,
    lineHeight: 28,
  },
  backLabel: {
    color: FitnessColors.secondaryText,
    fontSize: 14,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  titleBlock: {
    gap: 5,
    marginBottom: 4,
  },
  eyebrow: {
    color: FitnessColors.orange,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  title: {
    color: FitnessColors.text,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '900',
  },
  errorCard: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  errorText: {
    color: FitnessColors.red,
    fontSize: 14,
    lineHeight: 20,
  },
  metricRow: {
    gap: 12,
  },
  metricRowWide: {
    flexDirection: 'row',
  },
  metricCard: {
    flex: 1,
    minHeight: 142,
    justifyContent: 'center',
    gap: 7,
  },
  metricLabel: {
    color: FitnessColors.secondaryText,
    fontSize: 13,
    fontWeight: '600',
  },
  metricValue: {
    color: FitnessColors.text,
    fontSize: 30,
    fontWeight: '900',
  },
  metricCaption: {
    color: FitnessColors.secondaryText,
    fontSize: 11,
  },
  chartTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    color: FitnessColors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  chartUnit: {
    color: FitnessColors.secondaryText,
    fontSize: 12,
  },
  chart: {
    height: 166,
    overflow: 'hidden',
    position: 'relative',
  },
  chartArea: {
    position: 'absolute',
    backgroundColor: 'rgba(37,99,235,0.12)',
  },
  chartLine: {
    position: 'absolute',
    height: 3,
    borderRadius: 2,
    backgroundColor: FitnessColors.blue,
  },
  chartPoint: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
    borderColor: FitnessColors.blue,
  },
  chartLabels: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  chartLabel: {
    color: FitnessColors.secondaryText,
    fontSize: 10,
    textTransform: 'capitalize',
  },
  chartEmpty: {
    position: 'absolute',
    top: 8,
    color: FitnessColors.secondaryText,
    fontSize: 1,
  },
  chartBaseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#E8ECF2',
  },
  orangeSummary: {
    backgroundColor: FitnessColors.orange,
    borderRadius: 24,
    paddingVertical: 22,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  summaryMetric: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  summaryValue: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
  },
  summaryLabel: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 10,
    textAlign: 'center',
  },
  summaryDivider: {
    width: 1,
    height: 34,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  recentHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  recentCount: {
    color: FitnessColors.secondaryText,
    fontSize: 13,
  },
  loadingCard: {
    alignItems: 'center',
    paddingVertical: 30,
  },
  emptyState: {
    color: FitnessColors.secondaryText,
    fontSize: 14,
    lineHeight: 21,
  },
  recentCard: {
    gap: 14,
  },
  recentCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  recentCopy: {
    flex: 1,
    gap: 5,
  },
  recentTitle: {
    color: FitnessColors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  recentCategory: {
    color: FitnessColors.secondaryText,
    fontSize: 11,
  },
  recentStatus: {
    color: FitnessColors.green,
    fontSize: 11,
    fontWeight: '700',
  },
});
