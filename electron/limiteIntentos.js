// Limits wrong PIN attempts: after too many failures the login is locked for a while.
// It runs in the main process, so the interface cannot skip it.
export const MAX_INTENTOS = 5;
export const SEGUNDOS_BLOQUEO = 60;

export function crearLimitador(ahora = Date.now) {
  let fallos = 0;
  let bloqueadoHasta = 0;

  function segundosRestantes() {
    return Math.max(0, Math.ceil((bloqueadoHasta - ahora()) / 1000));
  }

  // "verificar" is the real login. It is not even called while locked.
  return function intentar(verificar) {
    if (segundosRestantes() > 0) {
      return { ok: false, bloqueado: true, segundos: segundosRestantes() };
    }

    const resultado = verificar();
    if (resultado.ok) {
      fallos = 0;
      return resultado;
    }

    fallos = fallos + 1;
    if (fallos >= MAX_INTENTOS) {
      fallos = 0;
      bloqueadoHasta = ahora() + SEGUNDOS_BLOQUEO * 1000;
      return { ok: false, bloqueado: true, segundos: SEGUNDOS_BLOQUEO };
    }
    return { ok: false, intentosRestantes: MAX_INTENTOS - fallos };
  };
}
