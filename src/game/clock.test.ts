import { describe, expect, it } from 'vitest';
import { formatClock, isTimeUp, newClock, pauseClock, remainingMs, secondsShown, startClock } from './clock';

describe('Minute Rush clock', () => {
  it("doesn't run until started", () => {
    const c = newClock(60_000);
    expect(remainingMs(c, 5_000)).toBe(60_000);
  });

  it('counts down once started', () => {
    const c = startClock(newClock(60_000), 1_000);
    expect(remainingMs(c, 11_000)).toBe(50_000);
    expect(secondsShown(c, 11_000)).toBe(50);
  });

  it('shows 60 at the start, 1 in the last second and 0 at the end', () => {
    const c = startClock(newClock(60_000), 0);
    expect(secondsShown(c, 0)).toBe(60);
    expect(secondsShown(c, 59_001)).toBe(1);
    expect(secondsShown(c, 60_000)).toBe(0);
  });

  it('stops at zero and reports time up', () => {
    const c = startClock(newClock(60_000), 0);
    expect(isTimeUp(c, 59_999)).toBe(false);
    expect(isTimeUp(c, 60_000)).toBe(true);
    expect(remainingMs(c, 90_000)).toBe(0);
  });

  it('pauses while the app is in the background', () => {
    let c = startClock(newClock(60_000), 0);
    c = pauseClock(c, 10_000); // 50 s left
    expect(remainingMs(c, 500_000)).toBe(50_000);
    c = startClock(c, 500_000);
    expect(remainingMs(c, 505_000)).toBe(45_000);
  });

  it('ignores a second start or a pause while paused', () => {
    let c = startClock(newClock(60_000), 0);
    c = startClock(c, 30_000); // already running: no restart
    expect(remainingMs(c, 30_000)).toBe(30_000);
    c = pauseClock(pauseClock(c, 40_000), 50_000);
    expect(remainingMs(c, 99_000)).toBe(20_000);
  });

  it('shows the time as m:ss', () => {
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(59)).toBe('0:59');
    expect(formatClock(9)).toBe('0:09');
    expect(formatClock(0)).toBe('0:00');
  });
});
