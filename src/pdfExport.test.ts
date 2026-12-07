import test from 'node:test';
import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import {
  buildPdfExportFilename,
  buildPdfFromSpec,
  calculateElementListContentHeightMm,
  estimateElementFicheHeightMm,
  hexToRgbTuple,
  paginateRowsByContentHeight,
  sanitizePdfText,
  type PdfListRow,
  type PrintPdfSpec,
} from './pdfExport.ts';

test('sanitizePdfText preserves French accents and strips unsupported emojis cleanly', () => {
  const input = '🖨️ Élément « Urgent » → Réunion d’équipe — œuvre (€50) • ✓';
  const clean = sanitizePdfText(input);
  assert.ok(clean.includes('Élément « Urgent » -> Réunion d\'équipe - oeuvre'));
  assert.ok(clean.includes('€50'));
  assert.ok(clean.includes('[OK]'));
  assert.ok(!clean.includes('🖨'));
});

test('Passe 2: sanitizePdfText preserves hierarchical sub-element indentation and converts ↳ to WinAnsi tree prefix', () => {
  assert.equal(sanitizePdfText('  ↳ Sous-élément niveau 1'), '  |- Sous-élément niveau 1');
  assert.equal(sanitizePdfText('    ↳ Sous-élément niveau 2'), '    |- Sous-élément niveau 2');
  assert.equal(sanitizePdfText('Synchronisation ↔ Bidirectionnelle'), 'Synchronisation <-> Bidirectionnelle');
});

test('hexToRgbTuple parses 6-digit and 3-digit hex colors with safe fallback', () => {
  assert.deepEqual(hexToRgbTuple('#dc2626'), [220, 38, 38]);
  assert.deepEqual(hexToRgbTuple('#0af'), [0, 170, 255]);
  assert.deepEqual(hexToRgbTuple('invalid', [1, 2, 3]), [1, 2, 3]);
});

test('buildPdfExportFilename produces clean ASCII filename with agenda, view, and ISO date', () => {
  const name = buildPdfExportFilename('Travail & Projets', 'Calendrier Mensuel (novembre 2026)', '2026-11-14');
  assert.equal(name, 'agenda_travail_projets_calendrier_mensuel_novembre_2026_2026-11-14.pdf');
});

test('calculateElementListContentHeightMm and paginateRowsByContentHeight insert page breaks accurately without orphan pages', () => {
  const rows: PdfListRow[] = Array.from({ length: 65 }, (_, idx) => ({
    date: '2026-11-14',
    priorityLabel: idx % 2 === 0 ? 'Urgent' : 'Normale',
    priorityColor: idx % 2 === 0 ? '#dc2626' : '#334155',
    titre: `Élément paginée numéro ${idx + 1} avec détails complets de suivi opérationnel`,
    desc: 'Description détaillée pour vérifier le calcul de hauteur et les sauts de page automatiques.',
    recurrence: '1x / sem.',
    responsable: 'Neuwels David',
    statut: idx === 0 ? 'Nouveau' : 'Active',
    isNouveau: idx === 0,
  }));

  const probeDoc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const contentWidth = probeDoc.internal.pageSize.getWidth() - 20;
  const pageHeight = probeDoc.internal.pageSize.getHeight();
  const colWidths = [22, 25, contentWidth - 22 - 25 - 22 - 28 - 19, 22, 28, 19];

  const breakdown = calculateElementListContentHeightMm(probeDoc, rows, colWidths);
  assert.equal(breakdown.rowHeightsMm.length, 65);
  assert.ok(breakdown.totalHeightMm > pageHeight * 2, 'Total calculated list height should exceed two A4 pages');

  const chunks = paginateRowsByContentHeight(rows, breakdown.rowHeightsMm, {
    pageHeightMm: pageHeight,
    topMarginMm: 27,
    bottomMarginMm: 15,
    headerHeightMm: breakdown.headerHeightMm,
  });
  assert.ok(chunks.length >= 3, `Expected at least 3 paginated chunks, got ${chunks.length}`);
  assert.equal(
    chunks.reduce((sum, c) => sum + c.rows.length, 0),
    rows.length,
    'Every element row must be preserved across page chunks'
  );

  const spec: PrintPdfSpec = {
    kind: 'list',
    agendaName: 'Travail',
    viewTitle: 'agenda des éléments (Vue Liste)',
    editedAt: 'Édité le 2026-11-14 à 10:20',
    rows,
  };

  const doc = buildPdfFromSpec(spec);
  const pageCount = doc.getNumberOfPages();
  assert.equal(
    pageCount,
    chunks.length,
    `Rendered PDF page count (${pageCount}) must match calculated chunk count (${chunks.length}) with zero orphan pages`
  );

  const pdfBytes = doc.output('arraybuffer');
  const header = Buffer.from(pdfBytes.slice(0, 8)).toString('ascii');
  assert.ok(header.startsWith('%PDF-'), `Expected %PDF- header, got ${header}`);
});

test('buildPdfFromSpec paginates cal_daily and long-description elements cleanly', () => {
  const longDesc = Array.from({ length: 12 }, (_, i) => `Ligne de description détaillée ${i + 1} sur le chantier.`).join('\n');
  const dailySpec: PrintPdfSpec = {
    kind: 'cal_daily',
    agendaName: 'Travail',
    viewTitle: 'Vue de la Journée (2026-11-14)',
    editedAt: 'Édité le 2026-11-14 à 10:20',
    rows: Array.from({ length: 14 }, (_, idx) => ({
      statut: 'Active',
      priorityLabel: 'Important',
      priorityColor: '#d97706',
      titre: `Intervention quotidienne #${idx + 1}`,
      desc: longDesc,
      notes: 'Vérifier les accès avant intervention.',
      responsable: 'Lemoine Claire',
    })),
  };

  const doc = buildPdfFromSpec(dailySpec);
  assert.ok(doc.getNumberOfPages() >= 2, `Expected multi-page cal_daily PDF, got ${doc.getNumberOfPages()}`);
});

test('buildPdfFromSpec generates landscape A4 PDF for monthly calendar and height-paginated bulk print', () => {
  const monthlySpec: PrintPdfSpec = {
    kind: 'cal_monthly',
    agendaName: 'Perso',
    viewTitle: 'Calendrier Mensuel (novembre 2026)',
    editedAt: 'Édité le 2026-11-14 à 10:20',
    headers: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    weeks: [
      [
        { dayNumber: null, elements: [] },
        { dayNumber: null, elements: [] },
        { dayNumber: null, elements: [] },
        { dayNumber: null, elements: [] },
        { dayNumber: null, elements: [] },
        { dayNumber: null, elements: [] },
        { dayNumber: 1, elements: [{ titre: 'Audit mensuel', priorityColor: '#2563eb' }] },
      ],
    ],
  };

  const monthlyDoc = buildPdfFromSpec(monthlySpec);
  assert.ok(monthlyDoc.internal.pageSize.getWidth() > monthlyDoc.internal.pageSize.getHeight());
  assert.equal(monthlyDoc.getNumberOfPages(), 1);

  const probeDoc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const sampleElement = {
    id: 10,
    date_prevue: '2026-11-14',
    titre: 'Livraison v1.6.2.4',
    statut: 'Active',
    priorityLabel: 'Urgent',
    priorityColor: '#dc2626',
    recurrence: 'Unique',
    responsable: 'Neuwels David',
    duree_prevue: 60,
    duree_reelle: 30,
    desc: 'Export PDF paginé avec calcul précis de hauteur et sauts de page automatiques.\nLigne 2\nLigne 3',
    notes: 'Validé',
  };
  const estimatedFicheHeight = estimateElementFicheHeightMm(probeDoc, sampleElement, 190);
  assert.ok(estimatedFicheHeight > 45 && estimatedFicheHeight < 120);

  const bulkSpec: PrintPdfSpec = {
    kind: 'bulk_print',
    agendaName: 'Travail',
    viewTitle: 'Impression groupée consolidée (2026-11-01 -> 2026-11-30)',
    editedAt: 'Édité le 2026-11-14 à 10:20',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    paramsRows: [['Nom', 'Travail']],
    persons: [{ id: 1, fullName: 'Neuwels David', role: 'Responsable', entreprise: 'DN Pro', assignedCount: 2 }],
    elements: Array.from({ length: 6 }, (_, i) => ({ ...sampleElement, id: 10 + i })),
  };

  const bulkDoc = buildPdfFromSpec(bulkSpec);
  assert.ok(bulkDoc.getNumberOfPages() >= 4, 'Bulk print with 6 detailed element fiches must auto-paginate element pages');
});

test('isPersistentErrorNotification keeps all error and validation messages persistent while allowing transient status notifications to auto-close', async () => {
  const { isPersistentErrorNotification } = await import('./logic.ts');

  // Tous les types danger / error restent affichés jusqu'à fermeture manuelle
  assert.equal(isPersistentErrorNotification('Erreur lecture fichier JSON : syntaxe invalide', 'danger'), true);
  assert.equal(isPersistentErrorNotification("L'impression directe a été bloquée par le navigateur.", 'error'), true);

  // Tous les avertissements de blocage, de validation ou d'anomalie restent affichés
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

  // Même un type 'info' commençant explicitement par Erreur / Échec / Impossible reste affiché
  assert.equal(isPersistentErrorNotification('Erreur réseau lors de la requête.', 'info'), true);

  // Les confirmations normales (succès, info, envoi corbeille réussi, chargement fugace) s'effacent normalement
  assert.equal(isPersistentErrorNotification('Paramètres mis à jour.', 'success'), false);
  assert.equal(isPersistentErrorNotification('Thème "Sombre (Par défaut)" appliqué !', 'info'), false);
  assert.equal(isPersistentErrorNotification('Élément #12 déplacé dans la corbeille.', 'warning'), false);
  assert.equal(isPersistentErrorNotification('3 élément(s) supprimé(s) définitivement.', 'warning'), false);
  assert.equal(isPersistentErrorNotification('Module ZIP en cours de chargement...', 'warning'), false);
});

test('buildUserManualPdf generates complete user manual PDF with exact 2-pass TOC, 6 required chapters, and sorted keyword index', async () => {
  const {
    USER_MANUAL_PDF_FILENAME,
    buildUserManualPdf,
    generateUserManualPdfBytes,
  } = await import('./userManualPdf.ts');

  assert.equal(USER_MANUAL_PDF_FILENAME, 'Mode_d_emploi_Mes_Agendas_Autonomes_v1.8.0.8.pdf');

  const built = buildUserManualPdf();
  assert.ok(built.pageCount >= 6, `Expected comprehensive multi-page manual (>= 6 pages), got ${built.pageCount}`);

  // Vérifier la présence des 6 parties demandées dans la Table des matières avec numéros de pages croissants et bornés
  const topChapters = built.toc.filter((e) => e.level === 1);
  assert.deepEqual(
    topChapters.map((c) => c.num),
    ['1', '2', '3', '4', '5', '6']
  );
  for (let i = 0; i < built.toc.length; i++) {
    const entry = built.toc[i];
    assert.ok(
      entry.page >= 1 && entry.page <= built.pageCount,
      `TOC page out of range for ${entry.num} ${entry.title}: ${entry.page}`
    );
    if (i > 0) {
      assert.ok(
        entry.page >= built.toc[i - 1].page,
        `TOC pages must be monotonic: ${built.toc[i - 1].num} (p.${built.toc[i - 1].page}) -> ${entry.num} (p.${entry.page})`
      );
    }
  }

  // Vérifier l'Index alphabétique par mots-clés (Chapitre 6)
  assert.ok(built.index.length >= 60, `Expected rich user keyword index (>= 60 entries), got ${built.index.length}`);
  for (let i = 0; i < built.index.length; i++) {
    const item = built.index[i];
    assert.ok(item.pages.length >= 1, `Keyword "${item.keyword}" must reference at least 1 page`);
    for (const p of item.pages) {
      assert.ok(p >= 2 && p <= built.pageCount, `Invalid content page ${p} for keyword "${item.keyword}"`);
    }
    if (i > 0) {
      assert.ok(
        built.index[i - 1].keyword.localeCompare(item.keyword, 'fr', { sensitivity: 'base' }) <= 0,
        `Index must be sorted alphabetically in French: "${built.index[i - 1].keyword}" vs "${item.keyword}"`
      );
    }
  }

  const pdfBytes = generateUserManualPdfBytes();
  assert.ok(pdfBytes.byteLength > 15_000, `Expected substantial PDF payload, got ${pdfBytes.byteLength} bytes`);
  const header = Buffer.from(pdfBytes.subarray(0, 8)).toString('ascii');
  assert.ok(header.startsWith('%PDF-'), `Expected valid PDF header, got ${header}`);
});

test('v1.7.1.15 Phase 4 : export PDF vectoriel element_fiche et bulk_print inclut les 5 rôles acteurs (dont Sous-traitant), catégories, parentId et média photo', async () => {
  const { buildUserManualPdf } = await import('./userManualPdf.ts');
  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  const probeDoc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const baseFiche = {
    id: 42,
    date_prevue: '22/11/2026',
    titre: '  ↳ Audit sous-ensemble électrique',
    statut: 'En cours',
    priorityLabel: 'Urgent',
    priorityColor: '#dc2626',
    recurrence: '1x / sem.',
    responsable: 'Alice Martin',
    demandeur: 'Bruno Leroy',
    executant: 'Claire Moreau',
    fournisseur: 'Delta Énergie SAS',
    duree_prevue: 90,
    duree_reelle: 45,
    desc: 'Contrôle complet du sous-ensemble.',
    notes: 'RAS sur le disjoncteur principal.',
  };

  const enrichedFiche = {
    ...baseFiche,
    sous_traitant: 'Élec Sous-Traitance Pro',
    categoriesLabel: 'Maintenance, Sécurité',
    parentLabel: '#10 - Maintenance annuelle site Nord',
    photo: tinyPngDataUrl,
  };

  const hBase = estimateElementFicheHeightMm(probeDoc, baseFiche, 190);
  const hEnriched = estimateElementFicheHeightMm(probeDoc, enrichedFiche, 190);
  assert.ok(
    hEnriched > hBase,
    `La hauteur calculée d'une fiche avec Sous-traitant + Parent + Catégories + Photo (${hEnriched} mm) doit dépasser la fiche de base (${hBase} mm)`
  );

  const ficheDoc = buildPdfFromSpec({
    kind: 'element_fiche',
    agendaName: 'Travail',
    viewTitle: 'Fiche détaillée - Élément #42',
    editedAt: 'Édité le 22/11/2026 à 10:30',
    versionLabel: 'Mes Agendas Autonomes v1.8.0.8',
    element: enrichedFiche,
  });
  assert.equal(ficheDoc.getNumberOfPages(), 1);
  const pageCommands = ((ficheDoc.internal as unknown as { pages: Array<string[] | null> }).pages[1] || []).join('\n');
  assert.ok(pageCommands.includes('Sous-traitant'), 'Le PDF vectoriel doit inclure le libellé Sous-traitant');
  assert.ok(pageCommands.includes('Delta'), 'Le PDF vectoriel doit inclure le fournisseur');
  assert.ok(pageCommands.includes('Maintenance annuelle site Nord'), 'Le PDF vectoriel doit inclure la référence parentLabel');

  const manual = buildUserManualPdf();
  assert.ok(
    manual.index.some((entry) => /sous-traitant/i.test(entry.keyword)),
    'Le Mode d’emploi PDF doit référencer le rôle Sous-traitant dans son index'
  );
});


