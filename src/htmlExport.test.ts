import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildHtmlExportFilename,
  generateBulkPrintDocumentHtml,
  generateElementFichePrintHtml,
  generateFullPrintHtmlPage,
  generateParametresFichePrintHtml,
  generatePersonFichePrintHtml,
} from './ui/core/printAndSpreadsheetUi.ts';
import { AppState } from './ui/core/appStateStore.ts';
import {
  USER_MANUAL_DOWNLOAD_FILENAME,
  USER_MANUAL_HTML_FILENAME,
  USER_MANUAL_HTML_ROUTE,
  buildUserManualHtml,
  generateUserManualHtmlString,
} from './userManualHtml.ts';
import { APP_VERSION, isPersistentErrorNotification, type AgendaElement, type Personne } from './logic.ts';

test('buildHtmlExportFilename produces clean ASCII filename with agenda, view, and ISO date', () => {
  const name = buildHtmlExportFilename('Travail & Projets', 'Calendrier Mensuel (novembre 2026)', '2026-11-14');
  assert.equal(name, 'agenda_travail_projets_calendrier_mensuel_novembre_2026_2026-11-14.html');
});

test('generateFullPrintHtmlPage generates 100% offline self-contained HTML with portrait/landscape @page, XSS escaping and zero literal <script tag in TS', () => {
  const portraitHtml = generateFullPrintHtmlPage('<section>Contenu test &amp; suivi</section>', {
    title: 'Vue Liste <script>alert(1)</script>',
    landscape: false,
    autoPrint: false,
  });

  assert.match(portraitHtml, /^<!DOCTYPE html>/i);
  assert.match(portraitHtml, /@page\s*\{\s*size:\s*A4 portrait;/);
  assert.match(portraitHtml, /thead\s*\{\s*display:\s*table-header-group;\s*\}/);
  assert.match(portraitHtml, /class="no-print"/);
  assert.match(portraitHtml, /window\.print\(\)/);
  assert.doesNotMatch(portraitHtml, /<title>[^<]*<script>/i);
  assert.doesNotMatch(portraitHtml, /window\.onload\s*=/);
  assert.doesNotMatch(portraitHtml, /https?:\/\/cdnjs\.cloudflare\.com/i);

  const landscapeHtml = generateFullPrintHtmlPage('<table><thead><tr><th>Lun</th></tr></thead></table>', {
    title: 'Calendrier Mensuel',
    landscape: true,
    autoPrint: true,
  });
  assert.match(landscapeHtml, /@page\s*\{\s*size:\s*A4 landscape;/);
  assert.match(landscapeHtml, /window\.onload\s*=/);

  // Règle d'or inlining Vite : jamais la sous-chaîne littérale "<script" dans les fichiers .ts
  const rootDir = process.cwd();
  const printUiSrc = fs.readFileSync(path.resolve(rootDir, 'src/ui/core/printAndSpreadsheetUi.ts'), 'utf8');
  const manualSrc = fs.readFileSync(path.resolve(rootDir, 'src/userManualHtml.ts'), 'utf8');
  assert.equal(printUiSrc.includes('<script'), false, 'printAndSpreadsheetUi.ts ne doit contenir aucune sous-chaîne littérale <script');
  assert.equal(manualSrc.includes('<script'), false, 'userManualHtml.ts ne doit contenir aucune sous-chaîne littérale <script');
});

test('isPersistentErrorNotification keeps all error and validation messages persistent while allowing transient status notifications to auto-close', () => {
  assert.equal(isPersistentErrorNotification('Erreur lecture fichier JSON : syntaxe invalide', 'danger'), true);
  assert.equal(isPersistentErrorNotification("L'impression directe a été bloquée par le navigateur.", 'error'), true);
  assert.equal(
    isPersistentErrorNotification(
      'Impossible de terminer cet élément parent tant que des sous-éléments sont actifs.',
      'warning'
    ),
    true
  );
  assert.equal(
    isPersistentErrorNotification('Le Code PIN maître doit comporter au moins 4 caractères.', 'warning'),
    true
  );
  assert.equal(isPersistentErrorNotification('Archive "test.zip" introuvable dans /backups/.', 'warning'), true);
  assert.equal(isPersistentErrorNotification('Erreur réseau lors de la requête.', 'info'), true);

  assert.equal(isPersistentErrorNotification('Paramètres mis à jour.', 'success'), false);
  assert.equal(isPersistentErrorNotification('Thème "Sombre (Par défaut)" appliqué !', 'info'), false);
  assert.equal(isPersistentErrorNotification('Élément #12 déplacé dans la corbeille.', 'warning'), false);
  assert.equal(isPersistentErrorNotification('3 élément(s) supprimé(s) définitivement.', 'warning'), false);
  assert.equal(isPersistentErrorNotification('Module ZIP en cours de chargement...', 'warning'), false);
});

test('generateElementFichePrintHtml, generatePersonFichePrintHtml, generateParametresFichePrintHtml and generateBulkPrintDocumentHtml render 5 roles and strict vocabulary', () => {
  const prevElements = [...AppState.elements];
  const prevPersonnes = [...AppState.personnes];
  const prevParametres = { ...AppState.parametres };
  try {
    const p1: Personne = { id_personne: 1, type_acteur: 2, nom: 'Martin', prenom: 'Alice', role: 'Responsable', entreprise: 'Atelier' };
    const p2: Personne = { id_personne: 2, type_acteur: 2, nom: 'Leroy', prenom: 'Bruno', role: 'Demandeur', entreprise: 'Client SA' };
    const p3: Personne = { id_personne: 3, type_acteur: 2, nom: 'Moreau', prenom: 'Claire', role: 'Exécutant', entreprise: 'Equipe A' };
    const p4: Personne = { id_personne: 4, type_acteur: 1, nom: 'Delta', prenom: 'Énergie', role: 'Fournisseur', entreprise: 'Delta Énergie SAS' };
    const p5: Personne = { id_personne: 5, type_acteur: 1, nom: 'Pro', prenom: 'Élec', role: 'Sous-traitant', entreprise: 'Élec Sous-Traitance Pro' };
    AppState.personnes = [p1, p2, p3, p4, p5];

    const parentEl: AgendaElement = {
      id_element: 10,
      id_responsable: 1,
      titre_element: 'Maintenance annuelle site Nord',
      date_prevue: '2026-11-10',
      priorite: 'Normale',
      statut: 'Activé',
      statutId: 'stat_active',
      selection: false,
      duree_prevue: 0,
      duree_reelle: 0,
      recursif: false,
      desc: '',
      notes: '',
    };
    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const childEl: AgendaElement = {
      id_element: 42,
      parentId: 10,
      id_responsable: 1,
      id_demandeur: 2,
      id_executant: 3,
      id_fournisseur: 4,
      id_sous_traitant: 5,
      titre_element: 'Audit sous-ensemble électrique',
      date_prevue: '2026-11-22',
      priorite: 'Urgente',
      statut: 'Activé',
      statutId: 'stat_active',
      selection: false,
      recursif: false,
      duree_prevue: 90,
      duree_reelle: 45,
      desc: 'Contrôle complet du sous-ensemble.',
      notes: 'RAS sur le disjoncteur principal.',
      medias: [{ id: 'm1', kind: 'image', dataUrl: tinyPngDataUrl, name: 'photo.png' }],
    };
    AppState.elements = [parentEl, childEl];

    const ficheHtml = generateElementFichePrintHtml(childEl);
    assert.ok(ficheHtml.includes('Sous-traitant'), 'La fiche HTML doit afficher le rôle Sous-traitant');
    assert.ok(ficheHtml.includes('Maintenance annuelle site Nord'), 'La fiche HTML doit afficher le parent');
    assert.ok(ficheHtml.includes(tinyPngDataUrl), 'La fiche HTML doit embarquer le média photo hors-ligne');
    assert.equal(/\bsous-t[aâ]ches?\b|\bt[aâ]ches?\b/i.test(ficheHtml), false, 'Zéro vocabulaire tâche/sous-tâche');

    const personHtml = generatePersonFichePrintHtml(p5);
    assert.ok(personHtml.includes('Élec Pro'));
    assert.ok(personHtml.includes('Éléments associés'));

    const paramsHtml = generateParametresFichePrintHtml(AppState.parametres);
    assert.ok(paramsHtml.includes('6 sections thématiques'));

    const bulkHtml = generateBulkPrintDocumentHtml('2026-11-01', '2026-11-30');
    assert.ok(bulkHtml.includes('Impression groupée consolidée'));
    assert.ok(bulkHtml.includes('Audit sous-ensemble électrique'));
    assert.equal(/\bsous-t[aâ]ches?\b|\bt[aâ]ches?\b/i.test(bulkHtml), false, 'Zéro vocabulaire tâche/sous-tâche dans bulkHtml');
  } finally {
    AppState.elements = prevElements;
    AppState.personnes = prevPersonnes;
    AppState.parametres = prevParametres;
  }
});

test('buildUserManualHtml generates complete 100% offline single-file HTML manual with 6 chapters, interactive search, sorted index and zero external CDNs', async () => {
  assert.equal(USER_MANUAL_HTML_ROUTE, './docs/mode-d-emploi.html');
  assert.equal(USER_MANUAL_HTML_FILENAME, 'mode-d-emploi.html');
  assert.equal(USER_MANUAL_DOWNLOAD_FILENAME, `Mode_d_emploi_Mes_Agendas_Autonomes_v${APP_VERSION}.html`);

  const built = buildUserManualHtml();
  const topChapters = built.toc.filter((e) => e.level === 1);
  assert.deepEqual(
    topChapters.map((c) => c.num),
    ['1', '2', '3', '4', '5', '6']
  );

  // Vérifier l'Index alphabétique par mots-clés (Chapitre 6)
  assert.ok(built.index.length >= 60, `Expected rich user keyword index (>= 60 entries), got ${built.index.length}`);
  assert.ok(
    built.index.some((entry) => /sous-traitant/i.test(entry.keyword)),
    'Le Mode d’emploi HTML doit référencer le rôle Sous-traitant dans son index'
  );
  for (let i = 0; i < built.index.length; i++) {
    const item = built.index[i];
    assert.ok(item.sectionIds.length >= 1, `Keyword "${item.keyword}" must reference at least 1 section`);
    if (i > 0) {
      assert.ok(
        built.index[i - 1].keyword.localeCompare(item.keyword, 'fr', { sensitivity: 'base' }) <= 0,
        `Index must be sorted alphabetically in French: "${built.index[i - 1].keyword}" vs "${item.keyword}"`
      );
    }
  }

  const html = generateUserManualHtmlString();
  assert.equal(html, built.html);
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.ok(html.includes(`v${APP_VERSION}`), 'Le manuel HTML doit embarquer APP_VERSION');
  assert.ok(html.includes('id="doc-search-input"'), 'Barre de recherche instantanée requise');
  assert.ok(html.includes('id="doc-theme-toggle"'), 'Bascule thème clair/sombre requise');
  assert.ok(html.includes('id="doc-download-btn"'), 'Bouton Enregistrer (.html) requis');
  assert.ok(html.includes('id="doc-print-btn"') && html.includes('window.print()'), 'Bouton Imprimer / PDF natif requis');
  assert.ok(html.includes('@media print'), 'Feuille de style @media print requise');
  assert.doesNotMatch(
    html,
    /(?:<(?:script|img|iframe|link)\b[^>]*(?:src|href)=["']https?:|url\(["']?https?:|@import\s+["']https?:|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|fonts\.googleapis\.com)/i,
    'Zéro CDN ou ressource externe dans mode-d-emploi.html'
  );
  assert.equal(html.includes('🗑️'), false, 'Zéro emoji corbeille 🗑️ dans mode-d-emploi.html');
  assert.equal(/\bsous-t[aâ]ches?\b|\bt[aâ]ches?\b/i.test(html), false, 'Zéro vocabulaire tâche/sous-tâche dans mode-d-emploi.html');

  const esbuild = await import('esbuild');
  const scriptBlocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.equal(scriptBlocks.length, 1, 'mode-d-emploi.html doit embarquer exactement 1 bloc script inline autonome');
  esbuild.transformSync(scriptBlocks[0][1], { loader: 'js', target: 'es2018' });

  const rootDir = process.cwd();
  const publicDocPath = path.resolve(rootDir, 'public/docs/mode-d-emploi.html');
  if (fs.existsSync(publicDocPath)) {
    assert.equal(
      fs.readFileSync(publicDocPath, 'utf8'),
      html,
      'public/docs/mode-d-emploi.html doit correspondre exactement à buildUserManualHtml()'
    );
  }
  const distDocPath = path.resolve(rootDir, 'dist/docs/mode-d-emploi.html');
  if (fs.existsSync(distDocPath)) {
    assert.equal(
      fs.readFileSync(distDocPath, 'utf8'),
      html,
      'dist/docs/mode-d-emploi.html doit correspondre exactement à buildUserManualHtml()'
    );
  }
});
