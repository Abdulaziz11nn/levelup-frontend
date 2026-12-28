import AsyncStorage from '@react-native-async-storage/async-storage';

export const ACTIVITY_STORAGE_KEY = '@levelup/daily-activity';

export type DailyActivity = {
  date: string;
  xp: number;
  completions: number;
};

function isDailyActivity(value: unknown): value is DailyActivity {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
    typeof entry.xp === 'number' &&
    Number.isFinite(entry.xp) &&
    entry.xp >= 0 &&
    typeof entry.completions === 'number' &&
    Number.isSafeInteger(entry.completions) &&
    entry.completions >= 0
  );
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentActivityStreak(
  activities: DailyActivity[],
  today = new Date(),
): number {
  const completedDates = new Set(
    activities.filter((entry) => entry.completions > 0).map((entry) => entry.date),
  );
  const cursor = new Date(today);
  if (!completedDates.has(getLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (completedDates.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function loadDailyActivity(): Promise<DailyActivity[]> {
  const raw = await AsyncStorage.getItem(ACTIVITY_STORAGE_KEY);
  if (raw === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isDailyActivity)) {
    throw new Error('Saved activity history has an invalid format.');
  }
  return parsed.slice().sort((first, second) => first.date.localeCompare(second.date));
}

export async function recordChallengeCompletion(xp: number): Promise<void> {
  if (!Number.isFinite(xp) || xp < 0) {
    throw new Error('Challenge XP must be a non-negative number.');
  }

  const activities = await loadDailyActivity();
  const date = getLocalDateKey();
  const today = activities.find((entry) => entry.date === date);
  const nextActivities = today
    ? activities.map((entry) =>
        entry.date === date
          ? { ...entry, xp: entry.xp + xp, completions: entry.completions + 1 }
          : entry,
      )
    : [...activities, { date, xp, completions: 1 }];

  await AsyncStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(nextActivities));
}
