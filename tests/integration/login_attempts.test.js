import { describe, it, expect } from 'vitest';
import { crearLimitador, MAX_INTENTOS, SEGUNDOS_BLOQUEO } from '../../electron/limiteIntentos.js';

const wrong = () => ({ ok: false });
const right = () => ({ ok: true, usuario: { nombre: 'Admin' } });

// A fake clock, so the tests do not have to wait.
function setup() {
  const clock = { now: 0 };
  return { clock: clock, attempt: crearLimitador(() => clock.now) };
}

function failTimes(attempt, times) {
  let result;
  for (let i = 0; i < times; i++) result = attempt(wrong);
  return result;
}

describe('login attempt limit', () => {
  it('counts down the remaining attempts', () => {
    const { attempt } = setup();
    expect(attempt(wrong).intentosRestantes).toBe(MAX_INTENTOS - 1);
    expect(attempt(wrong).intentosRestantes).toBe(MAX_INTENTOS - 2);
  });

  it('locks after too many failures, even for the right PIN', () => {
    const { attempt } = setup();
    expect(failTimes(attempt, MAX_INTENTOS).bloqueado).toBe(true);

    let checked = false;
    const result = attempt(() => {
      checked = true;
      return right();
    });
    expect(result.ok).toBe(false);
    expect(result.segundos).toBe(SEGUNDOS_BLOQUEO);
    expect(checked).toBe(false);
  });

  it('unlocks when the time has passed', () => {
    const { clock, attempt } = setup();
    failTimes(attempt, MAX_INTENTOS);
    clock.now = SEGUNDOS_BLOQUEO * 1000;
    expect(attempt(right).ok).toBe(true);
  });

  it('resets the count after a successful login', () => {
    const { attempt } = setup();
    failTimes(attempt, MAX_INTENTOS - 1);
    attempt(right);
    expect(attempt(wrong).intentosRestantes).toBe(MAX_INTENTOS - 1);
  });
});
