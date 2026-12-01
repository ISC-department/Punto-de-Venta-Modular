const ALLOWED_COMMANDS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER'];
const BLOCKED_WORDS = ['sqlite_', 'pragma', 'attach', 'detach', 'drop'];

export function validateQuery(sql, level, tables, existingTables) {
  if (typeof sql !== 'string' || sql.trim() === '') {
    throw new Error('Invalid query');
  }

  const text = sql.toLowerCase();
  for (const word of BLOCKED_WORDS) {
    if (text.includes(word)) {
      throw new Error('Query not allowed');
    }
  }

  const command = text.trim().split(/\s+/)[0].toUpperCase();
  if (!ALLOWED_COMMANDS.includes(command)) {
    throw new Error('Query not allowed');
  }

  const isRead = command === 'SELECT';
  if (!isRead && level !== 'editar') {
    throw new Error('Not authorized to modify data in this module');
  }

  const readTables = tables?.read ?? [];
  const writeTables = tables?.write ?? [];
  const allowedTables = isRead ? readTables : writeTables;

  for (const table of existingTables) {
    if (text.includes(table.toLowerCase()) && !allowedTables.includes(table)) {
      throw new Error(`Not authorized to use table ${table}`);
    }
  }
}
