/**
 * @file src/__tests__/testHelpers.ts
 * @description Utilitaires partagés pour les suites de tests modulaires (lecture de sources HTML/CSS/UI/Domaine/Stockage,
 * stockage local en mémoire et constructeurs de paramètres de test).
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Parametres } from '../logic.ts';

export function collectNonTestSrcFiles(srcDir: string, extensions: readonly string[]): string[] {
  const results: string[] = [];
  if (!fs.existsSync(srcDir)) return results;
  const entries = fs
    .readdirSync(srcDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const fullPath = path.join(srcDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectNonTestSrcFiles(fullPath, extensions));
    } else if (
      entry.isFile() &&
      extensions.some((ext) => entry.name.endsWith(ext)) &&
      !entry.name.endsWith('.test.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

export function readIndexHtmlWithStyles(rootDir: string): string {
  const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8');
  const stylesDir = path.resolve(rootDir, 'src/styles');
  if (!fs.existsSync(stylesDir)) return indexHtml;
  const cssBlocks = fs
    .readdirSync(stylesDir)
    .filter((f) => f.endsWith('.css'))
    .sort()
    .map((f) => fs.readFileSync(path.join(stylesDir, f), 'utf8'))
    .join('\n');
  return indexHtml.replace(
    '</head>',
    () => `  <style data-test-concatenated-styles>\n${cssBlocks}\n  </style>\n</head>`
  );
}

export function readUiModulesSources(rootDir: string): string {
  const uiDir = path.resolve(rootDir, 'src/ui');
  if (!fs.existsSync(uiDir)) return '';
  return collectNonTestSrcFiles(uiDir, ['.ts'])
    .map((fullPath) => fs.readFileSync(fullPath, 'utf8'))
    .join('\n');
}

export function readIndexHtmlWithStylesAndUi(rootDir: string): string {
  const base = readIndexHtmlWithStyles(rootDir);
  const uiSrc = readUiModulesSources(rootDir);
  return uiSrc ? `${base}\n${uiSrc}` : base;
}

export function readLogicAndDomainSources(rootDir: string): string {
  const parts = [fs.readFileSync(path.resolve(rootDir, 'src/logic.ts'), 'utf8')];
  const domainDir = path.resolve(rootDir, 'src/domain');
  if (fs.existsSync(domainDir)) {
    const domainFiles = fs
      .readdirSync(domainDir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .sort();
    for (const f of domainFiles) {
      parts.push(fs.readFileSync(path.join(domainDir, f), 'utf8'));
    }
  }
  return parts.join('\n');
}

export function readStorageEngineSources(rootDir: string): string {
  const parts = [fs.readFileSync(path.resolve(rootDir, 'src/storageEngine.ts'), 'utf8')];
  const storageDir = path.resolve(rootDir, 'src/storage');
  if (fs.existsSync(storageDir)) {
    for (const fullPath of collectNonTestSrcFiles(storageDir, ['.ts'])) {
      parts.push(fs.readFileSync(fullPath, 'utf8'));
    }
  }
  return parts.join('\n');
}

export class MemoryLocalStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

export function buildTestParametres(nom: string): Parametres {
  return {
    liste_nom: nom,
    liste_fichier: `${nom}.zip`,
    dernier_mois: 10,
    interface_mode: 'étendu',
    langue: 'fr',
    suppression_jours: 7,
    notifications_actives: true,
    notifications_muette: false,
    '1er_jour_semaine': 'Lundi',
    sauvegarde_auto_delai_minutes: 5,
    theme: 'sombre',
    jours_ouvres_auto: true,
    jours_non_travailles: ['Samedi', 'Dimanche'],
    nb_max_elements_jour: 5,
    max_server_backups: 10,
  };
}
