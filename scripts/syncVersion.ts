/**
 * @file scripts/syncVersion.ts
 * @description Outil interne autonome (zéro dépendance externe) de synchronisation et de contrôle
 * du numéro de version applicatif `APP_VERSION` de Mes Agendas Autonomes.
 *
 * Commandes :
 *   - `npm run bump-version` (`tsx scripts/syncVersion.ts --bump`) :
 *       Incrémente uniquement le dernier segment numérique de `APP_VERSION` (+1) depuis
 *       `src/domain/datesAndIdentity.ts`, propage la nouvelle version sur tous les fichiers
 *       synchronisés (sans jamais modifier `"name"` dans `metadata.json`, ni aucune clé
 *       `localStorage`/`IndexedDB`, ni `STORAGE_SCHEMA_VERSION`, ni les intitulés de tests historiques),
 *       puis exécute immédiatement la vérification complète `--check`.
 *   - `npm run check-version` (`tsx scripts/syncVersion.ts --check`) :
 *       Vérifie la cohérence stricte de `APP_VERSION` et le respect des invariants de rétrocompatibilité.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const IDENTITY_REL_PATH = 'src/domain/datesAndIdentity.ts';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractCurrentAppVersion(rootDir: string = ROOT_DIR): string {
  const src = fs.readFileSync(path.resolve(rootDir, IDENTITY_REL_PATH), 'utf8');
  const match = src.match(/export\s+const\s+APP_VERSION\s*=\s*['"](\d+(?:\.\d+)+)['"]/);
  if (!match) {
    throw new Error(`Impossible d'extraire APP_VERSION depuis ${IDENTITY_REL_PATH}`);
  }
  return match[1];
}

export function computeIncrementedVersion(version: string): string {
  const parts = version.trim().split('.');
  if (parts.length < 2 || parts.some((p) => !/^\d+$/.test(p))) {
    throw new Error(`Format de version invalide pour incrémentation (+1) : "${version}"`);
  }
  const lastIdx = parts.length - 1;
  parts[lastIdx] = String(Number(parts[lastIdx]) + 1);
  return parts.join('.');
}

function collectTestFiles(rootDir: string): string[] {
  const out: string[] = [];
  const walk = (dirRel: string) => {
    const abs = path.resolve(rootDir, dirRel);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(childRel);
      } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
        out.push(childRel);
      }
    }
  };
  walk('src');
  return out.sort();
}

function collectCssFiles(rootDir: string): string[] {
  const stylesDir = path.resolve(rootDir, 'src/styles');
  if (!fs.existsSync(stylesDir)) return [];
  return fs
    .readdirSync(stylesDir)
    .filter((f) => f.endsWith('.css'))
    .sort()
    .map((f) => `src/styles/${f}`);
}

function collectUiFiles(rootDir: string): string[] {
  const out: string[] = [];
  const walk = (dirRel: string) => {
    const abs = path.resolve(rootDir, dirRel);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const childRel = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(childRel);
      } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        out.push(childRel);
      }
    }
  };
  walk('src/ui');
  return out;
}

function collectStorageSources(rootDir: string): string {
  const parts: string[] = [];
  const facadeAbs = path.resolve(rootDir, 'src/storageEngine.ts');
  if (fs.existsSync(facadeAbs)) {
    parts.push(fs.readFileSync(facadeAbs, 'utf8'));
  }
  const walk = (dirRel: string) => {
    const abs = path.resolve(rootDir, dirRel);
    if (!fs.existsSync(abs)) return;
    const entries = fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const childRel = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(childRel);
      } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
        parts.push(fs.readFileSync(path.resolve(rootDir, childRel), 'utf8'));
      }
    }
  };
  walk('src/storage');
  return parts.join('\n');
}

export function bumpWorkspaceVersion(
  rootDir: string = ROOT_DIR,
  explicitTargetVersion?: string
): {
  oldVersion: string;
  newVersion: string;
  updatedFiles: string[];
} {
  const oldVersion = extractCurrentAppVersion(rootDir);
  const cleanedTarget = explicitTargetVersion?.trim().replace(/^v/i, '');
  if (cleanedTarget !== undefined && !/^\d+(?:\.\d+)+$/.test(cleanedTarget)) {
    throw new Error(`Format de version cible invalide : "${explicitTargetVersion}"`);
  }
  const newVersion = cleanedTarget ?? computeIncrementedVersion(oldVersion);
  if (newVersion === '1.7.1.7') {
    throw new Error('Collision interdite avec STORAGE_SCHEMA_VERSION (1.7.1.7).');
  }

  const oldLiteralRe = new RegExp(escapeRegExp(oldVersion), 'g');
  const oldEscapedDots = oldVersion.replace(/\./g, '\\\\.');
  const newEscapedDots = newVersion.replace(/\./g, '\\.');
  const oldEscapedRe = new RegExp(oldEscapedDots, 'g');

  const updatedFiles: string[] = [];
  const recordIfUpdated = (relPath: string, next: string) => {
    const absPath = path.resolve(rootDir, relPath);
    const prev = fs.readFileSync(absPath, 'utf8');
    if (prev !== next) {
      fs.writeFileSync(absPath, next, 'utf8');
      updatedFiles.push(relPath);
    }
  };

  // 1. Source unique d'identité : src/domain/datesAndIdentity.ts
  {
    const prev = fs.readFileSync(path.resolve(rootDir, IDENTITY_REL_PATH), 'utf8');
    const next = prev.replace(
      /export\s+const\s+APP_VERSION\s*=\s*['"]\d+(?:\.\d+)+['"]/,
      `export const APP_VERSION = '${newVersion}'`
    ).replace(oldLiteralRe, newVersion);
    recordIfUpdated(IDENTITY_REL_PATH, next);
  }

  // 2. Fichiers code / commentaires d'en-tête, feuilles CSS et modules UI
  const directTextTargets = [
    'src/logic.ts',
    'src/pwaManager.ts',
    'src/playfulLogoEscape.ts',
    'src/pdfExport.ts',
    'src/excelSync.ts',
    'src/userManualPdf.ts',
    'vite.config.ts',
    ...collectCssFiles(rootDir),
    ...collectUiFiles(rootDir),
  ];
  for (const relPath of directTextTargets) {
    const abs = path.resolve(rootDir, relPath);
    if (!fs.existsSync(abs)) continue;
    const prev = fs.readFileSync(abs, 'utf8');
    const next = prev
      .split('\n')
      .map((line) => {
        if (/agenda_v16|agenda_v17|mes_agendas_v1632_|mes_agendas_v1711_|mes_agendas_autonomes_v1711_|AgendaDesTachesDB_v161|MesAgendasStandaloneEngine_v1/.test(line)) {
          return line;
        }
        return line.replace(oldLiteralRe, newVersion);
      })
      .join('\n');
    recordIfUpdated(relPath, next);
  }

  // 3. index.html (toutes les mentions visibles/techniques courantes, sans jamais toucher aux clés localStorage/IndexedDB)
  {
    const prev = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
    const next = prev
      .split('\n')
      .map((line) => {
        if (/mes_agendas_v1632_|mes_agendas_v1711_|AgendaDesTachesDB_v161|MesAgendasStandaloneEngine_v1/.test(line)) {
          return line;
        }
        return line.replace(oldLiteralRe, newVersion);
      })
      .join('\n');
    recordIfUpdated('index.html', next);
  }

  // 4. package.json (uniquement le champ racine "version")
  {
    const prev = fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8');
    const next = prev.replace(
      /^(\s*"version"\s*:\s*")[^"]+(")/m,
      `$1${newVersion}$2`
    );
    recordIfUpdated('package.json', next);
  }

  // 5. metadata.json (UNIQUEMENT dans "description", interdiction absolue de modifier "name")
  {
    const raw = fs.readFileSync(path.resolve(rootDir, 'metadata.json'), 'utf8');
    const parsed = JSON.parse(raw) as { name?: string; description?: string };
    if (parsed.name !== 'Liste de tâches') {
      throw new Error(`Invariant violé : metadata.json "name" doit rester "Liste de tâches" (actuel: "${parsed.name}")`);
    }
    const next = raw.replace(
      /^(\s*"description"\s*:\s*")([^\n"]+)(")/m,
      (_full, p1: string, descBody: string, p3: string) => `${p1}${descBody.replace(oldLiteralRe, newVersion)}${p3}`
    );
    const reParsed = JSON.parse(next) as { name?: string };
    if (reParsed.name !== 'Liste de tâches') {
      throw new Error('Sécurité : refus de modifier "name" dans metadata.json');
    }
    recordIfUpdated('metadata.json', next);
  }

  // 6. public/manifest.webmanifest ("description")
  {
    const raw = fs.readFileSync(path.resolve(rootDir, 'public/manifest.webmanifest'), 'utf8');
    const next = raw.replace(
      /^(\s*"description"\s*:\s*")([^\n"]+)(")/m,
      (_full, p1: string, descBody: string, p3: string) => `${p1}${descBody.replace(oldLiteralRe, newVersion)}${p3}`
    );
    recordIfUpdated('public/manifest.webmanifest', next);
  }

  // 7. public/storage_bridge.php & public/sw.js
  for (const pubRel of ['public/storage_bridge.php', 'public/sw.js']) {
    const pubAbs = path.resolve(rootDir, pubRel);
    if (!fs.existsSync(pubAbs)) continue;
    const raw = fs.readFileSync(pubAbs, 'utf8');
    const next = raw.replace(oldLiteralRe, newVersion);
    recordIfUpdated(pubRel, next);
  }

  // 8. Assertions de version courante dans les fichiers de tests (sans modifier les titres `test('v...')`)
  for (const testRel of collectTestFiles(rootDir)) {
    const prev = fs.readFileSync(path.resolve(rootDir, testRel), 'utf8');
    const next = prev
      .split('\n')
      .map((line) => {
        if (/^\s*(?:test|describe|it)\s*\(/.test(line)) {
          return line;
        }
        return line.replace(oldEscapedRe, newEscapedDots).replace(oldLiteralRe, newVersion);
      })
      .join('\n');
    recordIfUpdated(testRel, next);
  }

  return { oldVersion, newVersion, updatedFiles };
}

export function checkWorkspaceVersionConsistency(rootDir: string = ROOT_DIR): {
  version: string;
  errors: string[];
} {
  const errors: string[] = [];
  let version = '';
  try {
    version = extractCurrentAppVersion(rootDir);
  } catch (err) {
    return { version: '', errors: [(err as Error).message] };
  }

  // 1. Façade src/logic.ts
  const logicSrc = fs.readFileSync(path.resolve(rootDir, 'src/logic.ts'), 'utf8');
  if (!/\bAPP_VERSION\b/.test(logicSrc)) {
    errors.push('src/logic.ts doit ré-exporter APP_VERSION.');
  }

  // 2. vite.config.ts lit APP_VERSION dynamiquement depuis src/domain/datesAndIdentity.ts
  const viteSrc = fs.readFileSync(path.resolve(rootDir, 'vite.config.ts'), 'utf8');
  if (!viteSrc.includes('src/domain/datesAndIdentity') || !viteSrc.includes('APP_VERSION')) {
    errors.push('vite.config.ts doit importer APP_VERSION depuis ./src/domain/datesAndIdentity.ts.');
  }

  // 3. package.json
  const pkg = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8')) as { version?: string };
  if (pkg.version !== version) {
    errors.push(`package.json version="${pkg.version}" != APP_VERSION="${version}"`);
  }

  // 4. metadata.json (exclusion stricte sur "name", présence dans "description")
  const meta = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'metadata.json'), 'utf8')) as {
    name?: string;
    description?: string;
  };
  if (meta.name !== 'Liste de tâches') {
    errors.push(`metadata.json "name" a été altéré ("${meta.name}") — doit rester "Liste de tâches".`);
  }
  if (!(meta.description || '').includes(`v${version}`)) {
    errors.push(`metadata.json "description" ne mentionne pas v${version}.`);
  }

  // 5. public/manifest.webmanifest
  const manifest = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'public/manifest.webmanifest'), 'utf8')) as {
    description?: string;
  };
  if (!(manifest.description || '').includes(`v${version}`)) {
    errors.push(`public/manifest.webmanifest "description" ne mentionne pas v${version}.`);
  }

  // 6. public/storage_bridge.php & public/sw.js
  const phpSrc = fs.readFileSync(path.resolve(rootDir, 'public/storage_bridge.php'), 'utf8');
  if (!phpSrc.includes(`'version' => '${version}'`)) {
    errors.push(`public/storage_bridge.php n'expose pas 'version' => '${version}'.`);
  }
  const swAbs = path.resolve(rootDir, 'public/sw.js');
  if (!fs.existsSync(swAbs)) {
    errors.push('public/sw.js doit exister pour le mode hors-ligne (PWA / Mode Avion).');
  } else {
    const swSrc = fs.readFileSync(swAbs, 'utf8');
    if (!swSrc.includes(`SW_APP_VERSION = '${version}'`)) {
      errors.push(`public/sw.js n'expose pas SW_APP_VERSION = '${version}'.`);
    }
  }

  // 7. index.html
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  if (!indexHtml.includes(`<title>Mes Agendas Autonomes - Version ${version}</title>`)) {
    errors.push(`index.html <title> n'affiche pas "Mes Agendas Autonomes - Version ${version}".`);
  }
  if (!new RegExp(`name=["']app-build-revision["']\\s+content=["']v${escapeRegExp(version)}["']`).test(indexHtml)) {
    errors.push(`index.html meta[name="app-build-revision"] n'affiche pas content="v${version}".`);
  }
  if (!indexHtml.includes(`Mes Agendas Autonomes v${version}`)) {
    errors.push(`index.html ne contient pas le libellé "Mes Agendas Autonomes v${version}".`);
  }

  // 8. Consommateurs dynamiques obligatoires
  for (const dynRel of [
    'src/pdfExport.ts',
    'src/excelSync.ts',
    'src/userManualPdf.ts',
    'src/playfulLogoEscape.ts',
    'src/ui/core/backupImportExportUi.ts',
    'src/ui/core/printAndSpreadsheetUi.ts',
    'src/ui/core/themeAndTypographyUi.ts',
  ]) {
    const content = fs.readFileSync(path.resolve(rootDir, dynRel), 'utf8');
    if (!content.includes('APP_VERSION') && !content.includes('APP_FULL_TITLE')) {
      errors.push(`${dynRel} doit consommer dynamiquement APP_VERSION ou APP_FULL_TITLE.`);
    }
  }

  // 9. Exclusions strictes de rétrocompatibilité (clés persistantes & schéma de stockage)
  const storageCombinedSrc = collectStorageSources(rootDir);
  const offlineStorageSrc = fs.readFileSync(path.resolve(rootDir, 'src/offlineStorage.ts'), 'utf8');
  const autonomousEnginesSrc = fs.readFileSync(path.resolve(rootDir, 'src/autonomousEngines.ts'), 'utf8');
  if (!storageCombinedSrc.includes("STORAGE_SCHEMA_VERSION = '1.7.1.7'")) {
    errors.push("STORAGE_SCHEMA_VERSION doit rester '1.7.1.7'.");
  }
  if (!storageCombinedSrc.includes('mes_agendas_v1632_') || !offlineStorageSrc.includes('mes_agendas_v1632_')) {
    errors.push('Les clés localStorage historiques mes_agendas_v1632_* doivent être strictement préservées.');
  }
  if (!storageCombinedSrc.includes('MesAgendasStandaloneEngine_v1')) {
    errors.push('Le nom de base IndexedDB MesAgendasStandaloneEngine_v1 doit être strictement préservé.');
  }
  if (!autonomousEnginesSrc.includes('AgendaDesTachesDB_v161')) {
    errors.push('Le nom de base IndexedDB AgendaDesTachesDB_v161 doit être strictement préservé.');
  }

  return { version, errors };
}

function main() {
  const rawArgs = process.argv.slice(2);
  const setIdx = rawArgs.indexOf('--set');
  const explicitTarget = setIdx !== -1 ? rawArgs[setIdx + 1] : undefined;
  if (setIdx !== -1 && !explicitTarget) {
    console.error('[ERREUR] Veuillez préciser une version après --set (ex. --set 1.7.2.0).');
    process.exit(1);
  }
  const args = new Set(rawArgs);
  const isBump = args.has('--bump') || Boolean(explicitTarget);
  const isCheck = args.has('--check') || !isBump;

  if (isBump) {
    const { oldVersion, newVersion, updatedFiles } = bumpWorkspaceVersion(
      ROOT_DIR,
      explicitTarget
    );
    console.log(`Version : v${oldVersion} -> v${newVersion} (${updatedFiles.length} fichiers synchronisés)`);
    for (const f of updatedFiles) {
      console.log(`  - ${f}`);
    }
  }

  if (isCheck || isBump) {
    const { version, errors } = checkWorkspaceVersionConsistency(ROOT_DIR);
    if (errors.length > 0) {
      console.error(`[ERREUR] Échec du contrôle de cohérence de version (v${version}) :`);
      for (const err of errors) {
        console.error(`  - ${err}`);
      }
      process.exit(1);
    }
    console.log(`[OK] Cohérence de version vérifiée avec succès : v${version}`);
  }
}

const isDirectCliExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(ROOT_DIR, 'scripts/syncVersion.ts');

if (isDirectCliExecution) {
  main();
}
