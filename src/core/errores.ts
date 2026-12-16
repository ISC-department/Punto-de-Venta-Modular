// Electron envuelve los errores del proceso principal con un texto tecnico
// ("Error invoking remote method 'x': Error: ..."). Aqui se deja solo el mensaje.
export function mensajeDeError(error: unknown): string {
  return String(error instanceof Error ? error.message : error).replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '');
}
