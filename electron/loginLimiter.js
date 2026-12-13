// Limits wrong PIN attempts: after too many failures the login is locked for a while.
// It runs in the main process, so the interface cannot skip it.
export const MAX_ATTEMPTS = 5;
export const LOCK_SECONDS = 60;

export function createLimiter(now = Date.now, { resetOnSuccess = true } = {}) {
  let failures = 0;
  let lockedUntil = 0;

  function secondsLeft() {
    return Math.max(0, Math.ceil((lockedUntil - now()) / 1000));
  }

  // "verify" is the real login. It is not even called while locked.
  return function attempt(verify) {
    if (secondsLeft() > 0) {
      return { ok: false, locked: true, seconds: secondsLeft() };
    }

    const result = verify();
    if (result.ok) {
      if (resetOnSuccess) failures = 0;
      return result;
    }

    failures = failures + 1;
    if (failures >= MAX_ATTEMPTS) {
      failures = 0;
      lockedUntil = now() + LOCK_SECONDS * 1000;
      return { ok: false, locked: true, seconds: LOCK_SECONDS };
    }
    return { ...result, attemptsLeft: MAX_ATTEMPTS - failures };
  };
}
