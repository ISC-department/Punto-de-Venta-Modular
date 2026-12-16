import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULES_FOLDER = path.join(__dirname, '../src/modules');

// A "valid" module is any folder inside src/modules that has a module.json.
// The _template folder starts with "_" on purpose so it is NEVER listed as a real module.
function moduleFolders() {
  return fs
    .readdirSync(MODULES_FOLDER, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name);
}

export function listAvailableModules() {
  return moduleFolders()
    .map((moduleId) => getManifest(moduleId))
    .filter(Boolean);
}

export function getManifest(moduleId) {
  const manifestPath = path.join(MODULES_FOLDER, moduleId, 'module.json');
  if (!fs.existsSync(manifestPath)) return null;

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

  const schemaPath = path.join(MODULES_FOLDER, moduleId, 'schema.sql');
  const schemaSql = fs.existsSync(schemaPath) ? fs.readFileSync(schemaPath, 'utf-8') : '';

  // "requires" is optional: the ids of the modules this one cannot work without.
  return { ...manifest, requires: manifest.requires ?? [], id: moduleId, schemaSql };
}
