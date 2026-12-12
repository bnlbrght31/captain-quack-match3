/**
 * A pausable countdown (Minute Rush). Pure: every function takes the current time, so it's
 * easy to test and it can pause while the app is in the background.
 */
export interface Clock {
  durationMs: number;
  /** Time used up before the current run started. */
  usedMs: number;
  /** When the current run started, or null while paused / not started. */
  startedAt: number | null;
}

export function newClock(durationMs: number): Clock {
  return { durationMs, usedMs: 0, startedAt: null };
}

export function startClock(clock: Clock, now: number): Clock {
  return clock.startedAt === null ? { ...clock, startedAt: now } : clock;
}

export function pauseClock(clock: Clock, now: number): Clock {
  if (clock.startedAt === null) return clock;
  return { ...clock, usedMs: Math.min(clock.durationMs, clock.usedMs + (now - clock.startedAt)), startedAt: null };
}

export function remainingMs(clock: Clock, now: number): number {
  const running = clock.startedAt === null ? 0 : now - clock.startedAt;
  return Math.max(0, clock.durationMs - clock.usedMs - running);
}

export function isTimeUp(clock: Clock, now: number): boolean {
  return remainingMs(clock, now) === 0;
}

/** Whole seconds to show: 60 at the start, 1 during the last second, 0 when it's over. */
export function secondsShown(clock: Clock, now: number): number {
  return Math.ceil(remainingMs(clock, now) / 1000);
}

/** 60 → "1:00", 9 → "0:09". */
export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
