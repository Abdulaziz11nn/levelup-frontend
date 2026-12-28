import AsyncStorage from '@react-native-async-storage/async-storage';

const APP_USAGE_STORAGE_KEY = '@levelup/active-usage-ms';
let activeSessionStartedAt: number | null = null;

export function startActiveUsageSession(): void {
  if (activeSessionStartedAt === null) {
    activeSessionStartedAt = Date.now();
  }
}

export function getCurrentActiveUsageMs(): number {
  return activeSessionStartedAt === null ? 0 : Date.now() - activeSessionStartedAt;
}

export async function loadStoredActiveUsageMs(): Promise<number> {
  const raw = await AsyncStorage.getItem(APP_USAGE_STORAGE_KEY);
  if (raw === null) {
    return 0;
  }
  const milliseconds = Number(raw);
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
    throw new Error('Saved app usage time has an invalid format.');
  }
  return milliseconds;
}

export async function finishActiveUsageSession(): Promise<void> {
  const startedAt = activeSessionStartedAt;
  activeSessionStartedAt = null;
  if (startedAt === null) {
    return;
  }

  const elapsed = Math.max(0, Date.now() - startedAt);
  if (elapsed === 0) {
    return;
  }

  const storedMilliseconds = await loadStoredActiveUsageMs();
  await AsyncStorage.setItem(
    APP_USAGE_STORAGE_KEY,
    String(storedMilliseconds + elapsed),
  );
}
