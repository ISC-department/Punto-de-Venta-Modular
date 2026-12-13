import { describe, it, expect } from 'vitest';
import { createLimiter, MAX_ATTEMPTS, LOCK_SECONDS } from '../../electron/loginLimiter.js';

const wrong = () => ({ ok: false });
const right = () => ({ ok: true, user: { name: 'Admin' } });

// A fake clock, so the tests do not have to wait.
function setup() {
  const clock = { now: 0 };
  return { clock: clock, attempt: createLimiter(() => clock.now) };
}

function failTimes(attempt, times) {
  let result;
  for (let i = 0; i < times; i++) result = attempt(wrong);
  return result;
}

describe('login attempt limit', () => {
  it('counts down the remaining attempts', () => {
    const { attempt } = setup();
    expect(attempt(wrong).attemptsLeft).toBe(MAX_ATTEMPTS - 1);
    expect(attempt(wrong).attemptsLeft).toBe(MAX_ATTEMPTS - 2);
  });

  it('locks after too many failures, even for the right PIN', () => {
    const { attempt } = setup();
    expect(failTimes(attempt, MAX_ATTEMPTS).locked).toBe(true);

    let checked = false;
    const result = attempt(() => {
      checked = true;
      return right();
    });
    expect(result.ok).toBe(false);
    expect(result.seconds).toBe(LOCK_SECONDS);
    expect(checked).toBe(false);
  });

  it('unlocks when the time has passed', () => {
    const { clock, attempt } = setup();
    failTimes(attempt, MAX_ATTEMPTS);
    clock.now = LOCK_SECONDS * 1000;
    expect(attempt(right).ok).toBe(true);
  });

  it('resets the count after a successful login', () => {
    const { attempt } = setup();
    failTimes(attempt, MAX_ATTEMPTS - 1);
    attempt(right);
    expect(attempt(wrong).attemptsLeft).toBe(MAX_ATTEMPTS - 1);
  });
});
