/**
 * @file src/__tests__/architectureGuard.test.ts
 * @description Garde-fou architectural permanent (Phase 6 / 6) :
 *   1. Détection de cycles d'imports (DFS) sur 100 % des modules TypeScript de `src/` + respect du graphe orienté acyclique (DAG) entre couches.
 *   2. Plafonds de taille des fichiers (`index.html`, façades, modules UI/Domaine/Stockage, suites de tests) et présence de `ARCHITECTURE_MAP.md`.
 *   3. Cohérence intégrale du versionnage applicatif (`checkWorkspaceVersionConsistency()`).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collectNonTestSrcFiles } from './testHelpers.ts';
import { checkWorkspaceVersionConsistency } from '../../scripts/syncVersion.ts';

function resolveLocalTsImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const baseResolved = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    baseResolved,
    `${baseResolved}.ts`,
    path.join(baseResolved, 'index.ts'),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile() && cand.endsWith('.ts')) {
      return cand;
    }
  }
  return null;
}

function classifyLayer(relPosix: string): string {
  if (relPosix === 'src/appEntry.ts') return 'entry';
  if (relPosix === 'src/ui/bootstrapApp.ts') return 'ui-bootstrap';
  if (relPosix.startsWith('src/ui/modals/')) return 'ui-modals';
  if (relPosix.startsWith('src/ui/views/')) return 'ui-views';
  if (relPosix.startsWith('src/ui/core/')) return 'ui-core';
  if (relPosix.startsWith('src/domain/') || relPosix === 'src/logic.ts') return 'domain';
  if (relPosix.startsWith('src/storage/') || relPosix === 'src/storageEngine.ts') return 'storage';
  return 'bridge-service';
}

test('Phase 6 / 6 — Garde-fou DAG : zéro cycle d’imports dans src/ et isolation stricte entre couches (Domaine -> Stockage -> UI Core -> UI Views -> UI Modals -> Bootstrap -> Entry)', () => {
  const rootDir = process.cwd();
  const srcDir = path.join(rootDir, 'src');
  const allTsFiles = collectNonTestSrcFiles(srcDir, ['.ts']);
  assert.ok(allTsFiles.length >= 25, 'Le code source modulaire doit comporter au moins 25 modules TypeScript');

  const fileSet = new Set(allTsFiles);
  const adj = new Map<string, string[]>();
  const importRe = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;

  for (const filePath of allTsFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    const fromRel = path.relative(rootDir, filePath).split(path.sep).join('/');
    const fromLayer = classifyLayer(fromRel);
    const deps: string[] = [];

    let match: RegExpExecArray | null;
    importRe.lastIndex = 0;
    while ((match = importRe.exec(content)) !== null) {
      const target = resolveLocalTsImport(filePath, match[1]);
      if (!target || !fileSet.has(target)) continue;
      deps.push(target);

      const toRel = path.relative(rootDir, target).split(path.sep).join('/');
      const toLayer = classifyLayer(toRel);

      assert.notEqual(
        toLayer,
        'entry',
        `Aucun module (${fromRel}) ne doit importer le point d'entrée racine src/appEntry.ts`
      );

      if (fromLayer === 'domain') {
        assert.equal(
          toLayer === 'domain',
          true,
          `Violation DAG : le module domaine ${fromRel} ne doit pas importer ${toRel} (couche ${toLayer})`
        );
      }
      if (fromLayer === 'storage') {
        assert.equal(
          toLayer.startsWith('ui-'),
          false,
          `Violation DAG : le module stockage ${fromRel} ne doit jamais dépendre de l'UI (${toRel})`
        );
      }
      if (fromLayer === 'ui-core') {
        assert.equal(
          ['ui-views', 'ui-modals', 'ui-bootstrap'].includes(toLayer),
          false,
          `Violation DAG : src/ui/core (${fromRel}) ne doit jamais importer une couche UI supérieure (${toRel})`
        );
      }
      if (fromLayer === 'ui-views') {
        assert.equal(
          ['ui-modals', 'ui-bootstrap'].includes(toLayer),
          false,
          `Violation DAG : src/ui/views (${fromRel}) ne doit jamais importer ${toRel} (${toLayer})`
        );
      }
      if (fromLayer === 'ui-modals') {
        assert.equal(
          toLayer === 'ui-bootstrap',
          false,
          `Violation DAG : src/ui/modals (${fromRel}) ne doit jamais importer bootstrapApp.ts (${toRel})`
        );
      }
    }

    adj.set(filePath, deps);
  }

  // Détection exhaustive de cycles (0 = non visité, 1 = en cours, 2 = terminé)
  const visitState = new Map<string, number>();
  const dfs = (node: string, stack: string[]) => {
    visitState.set(node, 1);
    for (const next of adj.get(node) || []) {
      const st = visitState.get(next) || 0;
      if (st === 1) {
        const cycle = [...stack, node, next]
          .map((p) => path.relative(rootDir, p).split(path.sep).join('/'))
          .join(' -> ');
        assert.fail(`Cycle d'imports détecté dans src/ : ${cycle}`);
      }
      if (st === 0) {
        dfs(next, [...stack, node]);
      }
    }
    visitState.set(node, 2);
  };

  for (const filePath of allTsFiles) {
    if ((visitState.get(filePath) || 0) === 0) {
      dfs(filePath, []);
    }
  }
});

test('Phase 6 / 6 — Garde-fou de modularité : plafonds de lignes alignés sur REGLES_PROJET §2.2 (index.html < 3 000, façades < 900, 9 contrôleurs de modales, suites src/__tests__/ < 7 500) et présence de ARCHITECTURE_MAP.md', () => {
  const rootDir = process.cwd();

  // 1. index.html allégé à sa structure HTML déclarative + amorçage minimal
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const indexLines = indexHtml.split('\n').length;
  assert.equal(
    indexLines < 3000,
    true,
    `index.html doit rester sous 3 000 lignes (REGLES_PROJET §2.2, actuel : ${indexLines} lignes)`
  );
  assert.equal(
    indexHtml.includes('bootAgendaApp'),
    true,
    'index.html doit amorcer l’application via window.AgendaUiBootstrap?.bootAgendaApp?.()'
  );

  // 2. Présence des 9 contrôleurs de modales + bootstrapApp.ts et absence de balises <script> littérales
  const expectedModalModules = [
    'modalManager.ts',
    'displaySizesModal.ts',
    'agendasManagerModal.ts',
    'storageVaultAndConflictModals.ts',
    'elementEditorAndMediaModal.ts',
    'settingsAndRefTablesModal.ts',
    'modulesSelectionModal.ts',
    'etatsManagerModal.ts',
    'mainMenuAndPrintModals.ts',
  ];
  for (const modName of expectedModalModules) {
    const abs = path.join(rootDir, 'src', 'ui', 'modals', modName);
    assert.equal(fs.existsSync(abs), true, `Module src/ui/modals/${modName} requis`);
    const content = fs.readFileSync(abs, 'utf8');
    const lines = content.split('\n').length;
    assert.equal(lines > 80 && lines < 4800, true, `${modName} doit respecter son plafond modulaire (${lines} lignes)`);
    assert.equal(/<\/?script\b/i.test(content), false, `Aucune balise <script> littérale dans ${modName}`);
  }

  const bootstrapAbs = path.join(rootDir, 'src', 'ui', 'bootstrapApp.ts');
  assert.equal(fs.existsSync(bootstrapAbs), true, 'src/ui/bootstrapApp.ts doit exister');
  const bootstrapLines = fs.readFileSync(bootstrapAbs, 'utf8').split('\n').length;
  assert.equal(bootstrapLines < 950, true, `src/ui/bootstrapApp.ts doit rester sous 950 lignes (${bootstrapLines} lignes)`);

  // 3. Plafonds sur les façades rétrocompatibles et sur l'ensemble des modules src/**/*.ts
  for (const facadeRel of ['src/logic.ts', 'src/storageEngine.ts']) {
    const lines = fs.readFileSync(path.join(rootDir, facadeRel), 'utf8').split('\n').length;
    assert.equal(lines < 900, true, `La façade ${facadeRel} doit rester sous 900 lignes (${lines} lignes)`);
  }

  for (const absFile of collectNonTestSrcFiles(path.join(rootDir, 'src'), ['.ts'])) {
    const rel = path.relative(rootDir, absFile).split(path.sep).join('/');
    const lines = fs.readFileSync(absFile, 'utf8').split('\n').length;
    assert.equal(
      lines < 5500,
      true,
      `Le module ${rel} dépasse le plafond architectural de 5 500 lignes (${lines} lignes)`
    );
  }

  // 4. Découpage des suites de tests ciblées sous src/__tests__/ et suppression des anciens monolithes de tests
  assert.equal(fs.existsSync(path.join(rootDir, 'src', 'logic.test.ts')), false, 'Ancien monolithe src/logic.test.ts supprimé');
  assert.equal(fs.existsSync(path.join(rootDir, 'src', 'standalone.test.ts')), false, 'Ancien monolithe src/standalone.test.ts supprimé');

  const expectedSplitTests = [
    'datesAndRecurrence.test.ts',
    'hierarchyAndFilters.test.ts',
    'storageConnection.test.ts',
    'storageVault.test.ts',
    'storageIoAndSync.test.ts',
    'importExportAndSecurity.test.ts',
    'standaloneBundleAndUiAudit.test.ts',
    'architectureGuard.test.ts',
  ];
  for (const testName of expectedSplitTests) {
    const absTest = path.join(rootDir, 'src', '__tests__', testName);
    assert.equal(fs.existsSync(absTest), true, `La suite ciblée src/__tests__/${testName} doit exister`);
    const lines = fs.readFileSync(absTest, 'utf8').split('\n').length;
    assert.equal(lines < 7500, true, `src/__tests__/${testName} doit rester sous 7 500 lignes (${lines} lignes)`);
  }

  // 5. Présence et concision de ARCHITECTURE_MAP.md à la racine
  const archMapAbs = path.join(rootDir, 'ARCHITECTURE_MAP.md');
  assert.equal(fs.existsSync(archMapAbs), true, 'ARCHITECTURE_MAP.md doit exister à la racine du dépôt');
  const archMapContent = fs.readFileSync(archMapAbs, 'utf8');
  const archMapLines = archMapContent.split('\n').length;
  assert.equal(
    archMapLines >= 35 && archMapLines <= 180,
    true,
    `ARCHITECTURE_MAP.md doit rester synthétique et lisible (${archMapLines} lignes)`
  );
  assert.equal(archMapContent.includes('src/domain/'), true);
  assert.equal(archMapContent.includes('src/storage/'), true);
  assert.equal(archMapContent.includes('src/ui/modals/'), true);
  assert.equal(
    archMapContent.includes('Google Drive / Android SAF') &&
      archMapContent.includes('readSafCompatibleBytes') &&
      archMapContent.includes('Évolution de cette solution'),
    true,
    'ARCHITECTURE_MAP.md doit documenter en permanence les règles de conformité et d’évolution pour les répertoires virtuels Google Drive / Android SAF'
  );
  assert.equal(
    archMapContent.includes('/REGLES_PROJET.md'),
    true,
    'ARCHITECTURE_MAP.md doit ordonner en permanence la lecture préalable de /REGLES_PROJET.md'
  );

  const reglesProjetAbs = path.join(rootDir, 'REGLES_PROJET.md');
  assert.equal(
    fs.existsSync(reglesProjetAbs),
    true,
    'REGLES_PROJET.md doit exister en permanence à la racine du dépôt'
  );
  const reglesProjetContent = fs.readFileSync(reglesProjetAbs, 'utf8');
  assert.equal(
    reglesProjetContent.includes('Mode Génération de Prompts') &&
      reglesProjetContent.includes('Nouveaux_Prompts.md'),
    true,
    'REGLES_PROJET.md doit consigner les règles du Mode Génération de Prompts'
  );

  // 6. Plafonds stricts sur les points d'entrée/règles cadres et présence des Tables des matières enrichies
  const ruleCeilings: Array<{ rel: string; max: number }> = [
    { rel: 'REGLES_PROJET.md', max: 260 },
    { rel: 'regles-evolutions/REGLES_EVOLUTIONS.md', max: 300 },
    { rel: 'REPRISE_TRAVAIL.md', max: 35 },
  ];
  for (const { rel, max } of ruleCeilings) {
    const fileAbs = path.join(rootDir, rel);
    assert.equal(fs.existsSync(fileAbs), true, `Le fichier de règles ${rel} doit exister`);
    const lineCount = fs.readFileSync(fileAbs, 'utf8').split('\n').length;
    assert.equal(
      lineCount < max,
      true,
      `${rel} doit rester strictement sous son plafond de ${max} lignes (actuel : ${lineCount} lignes)`
    );
  }

  const masterDocPath = path.join(rootDir, 'regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md');
  assert.equal(fs.existsSync(masterDocPath), true, 'Reflexion_Generalisation_Agendas_Universels.md doit exister');
  const masterLines = fs.readFileSync(masterDocPath, 'utf8').split('\n');
  const idxSec1 = masterLines.findIndex((line) => line.startsWith('## 1. '));
  const idxSec2 = masterLines.findIndex((line) => line.startsWith('## 2. '));
  assert.equal(idxSec1 > 0 && idxSec2 > idxSec1, true, 'Reflexion_Generalisation_Agendas_Universels.md doit contenir ## 1. et ## 2.');
  assert.equal(
    idxSec2 < 120,
    true,
    `La tête de Reflexion_Generalisation_Agendas_Universels.md avant ## 2. doit rester < 120 lignes (actuel : ${idxSec2} lignes)`
  );
  const execBlockLines = idxSec2 - idxSec1;
  assert.equal(
    execBlockLines < 90,
    true,
    `Le Bloc Exécutif §1 de Reflexion_Generalisation_Agendas_Universels.md doit rester < 90 lignes (actuel : ${execBlockLines} lignes)`
  );

  const tocRequiredDocs = [
    'regles-evolutions/REGLES_UI.md',
    'regles-evolutions/Reflexion_Generalisation_Agendas_Universels.md',
    'regles-evolutions/Strategie_Reimplantation_FromScratch_Mere_Declarative.md',
    'regles-evolutions/ANNEXE_1_SPECIFICATIONS_FONCTIONNELLES.md',
    'regles-evolutions/ANNEXE_2_ARCHITECTURE_TECHNIQUE.md',
    'regles-evolutions/ANNEXE_3_FEUILLE_DE_ROUTE_JALONS.md',
    'regles-evolutions/Resume_Sequentiel_Evolution_Agendas.md',
    'regles-evolutions/Inventaire_Elements_Codes_En_Dur_Et_Parametrage.md',
  ];
  for (const rel of tocRequiredDocs) {
    const fileAbs = path.join(rootDir, rel);
    assert.equal(fs.existsSync(fileAbs), true, `Le document ${rel} doit exister`);
    const content = fs.readFileSync(fileAbs, 'utf8');
    assert.equal(
      content.includes('## Table des matières'),
      true,
      `${rel} doit comporter une ## Table des matières enrichie en début de fichier`
    );
  }

  const storageFacadeContent = fs.readFileSync(path.join(rootDir, 'src', 'storageEngine.ts'), 'utf8');
  for (const requiredSafSymbol of [
    'isAndroidSafWriteBlockedError',
    'readSafCompatibleBytes',
    'readSafCompatibleText',
  ]) {
    assert.equal(
      storageFacadeContent.includes(requiredSafSymbol),
      true,
      `src/storageEngine.ts doit exporter en permanence ${requiredSafSymbol} pour la conformité aux dossiers virtuels SAF`
    );
  }
});

test('Phase 6 / 6 — Garde-fou de versionnage et de rétrocompatibilité : checkWorkspaceVersionConsistency() sans erreur', () => {
  const result = checkWorkspaceVersionConsistency(process.cwd());
  assert.deepEqual(
    result.errors,
    [],
    `Incohérence de version détectée (v${result.version}) : ${result.errors.join(' | ')}`
  );
});
