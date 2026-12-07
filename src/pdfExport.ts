import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { APP_FULL_TITLE, formatDateFR } from './logic.ts';

export interface PdfListRow {
  date: string;
  priorityLabel: string;
  priorityColor: string;
  titre: string;
  isVirtual?: boolean;
  desc?: string;
  recurrence: string;
  responsable: string;
  statut: string;
  isNouveau?: boolean;
}

export interface PdfDailyRow {
  statut: string;
  priorityLabel: string;
  priorityColor: string;
  titre: string;
  isVirtual?: boolean;
  desc?: string;
  notes?: string;
  responsable: string;
  isNouveau?: boolean;
}

export interface PdfWeeklyDay {
  dayLabel: string;
  elements: Array<{
    titre: string;
    priorityLabel: string;
    priorityColor: string;
    recurrence: string;
    statut: string;
    isVirtual?: boolean;
    isNouveau?: boolean;
  }>;
}

export interface PdfMonthlyCell {
  dayNumber: number | null;
  elements: Array<{
    titre: string;
    priorityColor: string;
    isVirtual?: boolean;
    isNouveau?: boolean;
  }>;
}

export interface PdfAnnualMonth {
  monthName: string;
  elements: Array<{
    date: string;
    titre: string;
    priorityLabel: string;
    priorityColor: string;
    isVirtual?: boolean;
    isNouveau?: boolean;
  }>;
}

export interface PdfElementFicheData {
  id: number;
  date_prevue: string;
  titre: string;
  statut: string;
  priorityLabel: string;
  priorityColor: string;
  recurrence: string;
  responsable: string;
  demandeur?: string;
  executant?: string;
  fournisseur?: string;
  sous_traitant?: string;
  categoriesLabel?: string;
  parentLabel?: string;
  duree_prevue: number;
  duree_reelle: number;
  desc?: string;
  notes?: string;
  photo?: string;
}

export interface PdfPersonFicheData {
  id: number;
  fullName: string;
  role: string;
  entreprise?: string;
  assignedCount: number;
  photo?: string;
}

export type PrintPdfSpec =
  | {
      kind: 'list';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      rows: PdfListRow[];
    }
  | {
      kind: 'cal_daily';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      rows: PdfDailyRow[];
    }
  | {
      kind: 'cal_weekly';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      days: PdfWeeklyDay[];
    }
  | {
      kind: 'cal_monthly';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      headers: string[];
      weeks: PdfMonthlyCell[][];
    }
  | {
      kind: 'cal_annual';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      year: number;
      months: PdfAnnualMonth[];
    }
  | {
      kind: 'element_fiche';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      element: PdfElementFicheData;
    }
  | {
      kind: 'person_fiche';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      person: PdfPersonFicheData;
    }
  | {
      kind: 'params_fiche';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      rows: Array<[string, string]>;
    }
  | {
      kind: 'bulk_print';
      agendaName: string;
      viewTitle: string;
      editedAt: string;
      versionLabel?: string;
      startDate: string;
      endDate: string;
      paramsRows: Array<[string, string]>;
      persons: PdfPersonFicheData[];
      elements: PdfElementFicheData[];
    };

export function sanitizePdfText(input: unknown): string {
  if (input === null || input === undefined) return '';
  let text = String(input);

  // Préserve l'indentation hiérarchique des sous-éléments ("  ↳ Titre") avant normalisation des espaces
  const INDENT_SENTINEL = '\u001F';
  text = text.replace(/(^|\r?\n)([ \t]*)\u21B3[ \t]*/g, (_match, linePrefix: string, indentSpaces: string) => {
    const rawSpaceCount = indentSpaces.replace(/\t/g, '  ').length;
    const depth = Math.max(1, Math.round(rawSpaceCount / 2));
    return `${linePrefix}${INDENT_SENTINEL.repeat(depth * 2)}|- `;
  });

  text = text
    .replace(/\u21B3/g, '|- ')
    .replace(/\u2192|\u2794/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2194|\u21C4/g, '<->')
    .replace(/\u2713|\u2714/g, '[OK]')
    .replace(/\u2715|\u2716/g, 'x')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/\u0178/g, 'Y')
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')
    .replace(/[\uFE00-\uFE0F\u200D]/g, '')
    .replace(/[\u2600-\u27BF]/g, '');

  // Conserve les caractères ASCII imprimables + Latin-1 / accents français + sentinelle d'indentation
  let cleaned = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      code === 10 ||
      code === 13 ||
      code === 0x001f ||
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 255) ||
      code === 0x20ac
    ) {
      cleaned += text[i];
    }
  }
  return cleaned
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim()
    .replace(/\u001F/g, ' ');
}

export function hexToRgbTuple(
  hex: string | undefined | null,
  fallback: [number, number, number] = [15, 23, 42]
): [number, number, number] {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return fallback;
}

export function buildPdfExportFilename(
  agendaName: string,
  viewLabel: string,
  dateIso: string
): string {
  const slugify = (val: string, fallback: string) => {
    const base = (val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return base || fallback;
  };
  const aSlug = slugify(agendaName, 'agenda');
  const vSlug = slugify(viewLabel, 'document').slice(0, 36);
  const dSlug = /^\d{4}-\d{2}-\d{2}$/.test(dateIso || '') ? dateIso : 'export';
  return `agenda_${aSlug}_${vSlug}_${dSlug}.pdf`;
}

const DEFAULT_VERSION_LABEL = APP_FULL_TITLE;
const PAGE_MARGIN_X = 10;
const HEADER_TOP_MARGIN = 27;
const FOOTER_BOTTOM_MARGIN = 15;
const PT_TO_MM = 25.4 / 72;
const DEFAULT_LINE_HEIGHT_FACTOR = 1.15;

export interface ElementListHeightBreakdown {
  headerHeightMm: number;
  rowHeightsMm: number[];
  totalHeightMm: number;
}

export interface PaginatedChunk<T> {
  pageIndex: number;
  rows: T[];
  estimatedHeightMm: number;
  overflowSingleRow: boolean;
}

export function measureTextBlockHeightMm(
  doc: jsPDF,
  text: string,
  maxWidthMm: number,
  fontSizePt: number,
  lineHeightFactor: number = DEFAULT_LINE_HEIGHT_FACTOR
): number {
  const safeText = sanitizePdfText(text);
  if (!safeText) {
    return fontSizePt * PT_TO_MM * lineHeightFactor;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSizePt);
  const effectiveWidth = Math.max(4, maxWidthMm);
  const lines = doc.splitTextToSize(safeText, effectiveWidth) as string[];
  const lineCount = Math.max(1, lines.length);
  return lineCount * fontSizePt * PT_TO_MM * lineHeightFactor;
}

export function estimateTableRowHeightMm(
  doc: jsPDF,
  cells: Array<{ text: string; colSpan?: number }>,
  colWidthsMm: number[],
  opts: {
    fontSizePt: number;
    cellPaddingMm: number;
    lineHeightFactor?: number;
  }
): number {
  const factor = opts.lineHeightFactor ?? DEFAULT_LINE_HEIGHT_FACTOR;
  let maxTextHeightMm = opts.fontSizePt * PT_TO_MM * factor;
  let colCursor = 0;

  for (const cell of cells) {
    const span = Math.max(1, cell.colSpan ?? 1);
    let spannedWidth = 0;
    for (let s = 0; s < span && colCursor + s < colWidthsMm.length; s++) {
      spannedWidth += colWidthsMm[colCursor + s];
    }
    colCursor += span;
    const textWidth = Math.max(4, spannedWidth - opts.cellPaddingMm * 2 - 0.6);
    const cellHeight = measureTextBlockHeightMm(doc, cell.text, textWidth, opts.fontSizePt, factor);
    if (cellHeight > maxTextHeightMm) {
      maxTextHeightMm = cellHeight;
    }
  }

  return maxTextHeightMm + opts.cellPaddingMm * 2 + 0.5;
}

export function estimateListRowHeightMm(
  doc: jsPDF,
  row: PdfListRow,
  colWidthsMm: number[]
): number {
  const titleText =
    sanitizePdfText(row.titre) +
    (row.isVirtual ? ' (occurrence)' : '') +
    (row.desc ? `\n${sanitizePdfText(row.desc)}` : '');

  return estimateTableRowHeightMm(
    doc,
    [
      { text: row.date || '' },
      { text: row.priorityLabel || '' },
      { text: titleText },
      { text: row.recurrence || 'Unique' },
      { text: row.responsable || '' },
      { text: row.statut || '' },
    ],
    colWidthsMm,
    { fontSizePt: 8.5, cellPaddingMm: 2.3 }
  );
}

export function estimateDailyRowHeightMm(
  doc: jsPDF,
  row: PdfDailyRow,
  colWidthsMm: number[]
): number {
  const parts = [sanitizePdfText(row.titre)];
  if (row.isVirtual) parts[0] += ' (occurrence)';
  if (row.desc) parts.push(sanitizePdfText(row.desc));
  if (row.notes) parts.push(`Notes : ${sanitizePdfText(row.notes)}`);

  return estimateTableRowHeightMm(
    doc,
    [
      { text: row.statut || '' },
      { text: row.priorityLabel || '' },
      { text: parts.join('\n') },
      { text: row.responsable || '' },
    ],
    colWidthsMm,
    { fontSizePt: 8.5, cellPaddingMm: 2.5 }
  );
}

export function calculateElementListContentHeightMm(
  doc: jsPDF,
  rows: PdfListRow[],
  colWidthsMm: number[]
): ElementListHeightBreakdown {
  const headerHeightMm = estimateTableRowHeightMm(
    doc,
    [
      { text: 'Date' },
      { text: 'Priorité' },
      { text: "Titre de l'élément & Description" },
      { text: 'Récurrence' },
      { text: 'Responsable' },
      { text: 'Statut' },
    ],
    colWidthsMm,
    { fontSizePt: 8.5, cellPaddingMm: 2.3 }
  );

  const rowHeightsMm = rows.map((row) => estimateListRowHeightMm(doc, row, colWidthsMm));
  const bodyHeight = rowHeightsMm.reduce((acc, h) => acc + h, 0);
  return {
    headerHeightMm,
    rowHeightsMm,
    totalHeightMm: headerHeightMm + bodyHeight,
  };
}

export function paginateRowsByContentHeight<T>(
  rows: T[],
  rowHeightsMm: number[],
  options: {
    pageHeightMm: number;
    topMarginMm?: number;
    bottomMarginMm?: number;
    headerHeightMm: number;
  }
): Array<PaginatedChunk<T>> {
  const topMargin = options.topMarginMm ?? HEADER_TOP_MARGIN;
  const bottomMargin = options.bottomMarginMm ?? FOOTER_BOTTOM_MARGIN;
  const usableBodyHeightMm = Math.max(
    20,
    options.pageHeightMm - topMargin - bottomMargin - options.headerHeightMm - 1.5
  );

  if (rows.length === 0) {
    return [
      {
        pageIndex: 0,
        rows: [],
        estimatedHeightMm: options.headerHeightMm,
        overflowSingleRow: false,
      },
    ];
  }

  const chunks: Array<PaginatedChunk<T>> = [];
  let currentRows: T[] = [];
  let currentBodyHeightMm = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowHeight = Math.max(4, rowHeightsMm[i] ?? 8);

    if (currentRows.length > 0 && currentBodyHeightMm + rowHeight > usableBodyHeightMm) {
      chunks.push({
        pageIndex: chunks.length,
        rows: currentRows,
        estimatedHeightMm: options.headerHeightMm + currentBodyHeightMm,
        overflowSingleRow: false,
      });
      currentRows = [];
      currentBodyHeightMm = 0;
    }

    currentRows.push(row);
    currentBodyHeightMm += rowHeight;

    if (rowHeight > usableBodyHeightMm && currentRows.length === 1) {
      chunks.push({
        pageIndex: chunks.length,
        rows: currentRows,
        estimatedHeightMm: options.headerHeightMm + currentBodyHeightMm,
        overflowSingleRow: true,
      });
      currentRows = [];
      currentBodyHeightMm = 0;
    }
  }

  if (currentRows.length > 0) {
    chunks.push({
      pageIndex: chunks.length,
      rows: currentRows,
      estimatedHeightMm: options.headerHeightMm + currentBodyHeightMm,
      overflowSingleRow: false,
    });
  }

  return chunks;
}

export function estimateElementFicheHeightMm(
  doc: jsPDF,
  element: PdfElementFicheData,
  contentWidthMm: number
): number {
  const hasPhoto = Boolean(element.photo && detectImageFormatFromDataUrl(element.photo));
  const titleWidth = hasPhoto ? contentWidthMm - 28 : contentWidthMm - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  const titleLines = doc.splitTextToSize(sanitizePdfText(element.titre || '(Sans titre)'), titleWidth) as string[];
  const headerBlockHeight = 4.5 + Math.max(1, titleLines.length) * 4.8 + 4;

  const colWidths = [
    contentWidthMm * 0.18,
    contentWidthMm * 0.32,
    contentWidthMm * 0.18,
    contentWidthMm * 0.32,
  ];
  const tableOpts = { fontSizePt: 8.5, cellPaddingMm: 2.2 };
  const tableRowsHeight =
    estimateTableRowHeightMm(
      doc,
      [
        { text: 'Responsable' },
        { text: element.responsable || '' },
        { text: 'Demandeur' },
        { text: element.demandeur || '-' },
      ],
      colWidths,
      tableOpts
    ) +
    estimateTableRowHeightMm(
      doc,
      [
        { text: 'Exécutant' },
        { text: element.executant || '-' },
        { text: 'Fournisseur' },
        { text: element.fournisseur || '-' },
      ],
      colWidths,
      tableOpts
    ) +
    estimateTableRowHeightMm(
      doc,
      [
        { text: 'Sous-traitant' },
        { text: element.sous_traitant || '-' },
        { text: 'Catégories / Parent' },
        {
          text:
            [element.categoriesLabel, element.parentLabel]
              .map((s) => (s || '').trim())
              .filter((s) => s && s !== '-')
              .join(' • ') || '-',
        },
      ],
      colWidths,
      tableOpts
    ) +
    estimateTableRowHeightMm(
      doc,
      [
        { text: 'Durée prévue' },
        { text: `${Number(element.duree_prevue) || 0} min` },
        { text: 'Durée réelle' },
        { text: `${Number(element.duree_reelle) || 0} min` },
      ],
      colWidths,
      tableOpts
    ) +
    estimateTableRowHeightMm(
      doc,
      [{ text: 'Description' }, { text: element.desc || 'Aucune description', colSpan: 3 }],
      colWidths,
      tableOpts
    ) +
    estimateTableRowHeightMm(
      doc,
      [{ text: 'Notes' }, { text: element.notes || 'Aucune note', colSpan: 3 }],
      colWidths,
      tableOpts
    );

  return Math.max(hasPhoto ? 24 : 0, headerBlockHeight) + tableRowsHeight + 5;
}

function drawPageHeader(
  doc: jsPDF,
  opts: {
    versionLabel: string;
    viewTitle: string;
    agendaName: string;
    editedAt: string;
  }
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(opts.versionLabel), PAGE_MARGIN_X, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const subLines = doc.splitTextToSize(sanitizePdfText(opts.viewTitle), pageWidth * 0.58);
  doc.text(subLines[0] || '', PAGE_MARGIN_X, 17);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Agenda : ${sanitizePdfText(opts.agendaName)}`, pageWidth - PAGE_MARGIN_X, 11.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(sanitizePdfText(opts.editedAt), pageWidth - PAGE_MARGIN_X, 16.5, {
    align: 'right',
  });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(PAGE_MARGIN_X, 20.5, pageWidth - PAGE_MARGIN_X, 20.5);
}

function applyAllPageFooters(
  doc: jsPDF,
  versionLabel: string,
  agendaName: string
): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const footerLineY = pageHeight - 11;
  const footerTextY = pageHeight - 6.5;

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(PAGE_MARGIN_X, footerLineY, pageWidth - PAGE_MARGIN_X, footerLineY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${sanitizePdfText(versionLabel)} - ${sanitizePdfText(agendaName)}`,
      PAGE_MARGIN_X,
      footerTextY
    );
    doc.text(`Page ${page} / ${totalPages}`, pageWidth - PAGE_MARGIN_X, footerTextY, {
      align: 'right',
    });
  }
}

function getLastAutoTableY(doc: jsPDF, fallbackY: number): number {
  const typed = doc as unknown as { lastAutoTable?: { finalY?: number } };
  const val = typed.lastAutoTable?.finalY;
  return typeof val === 'number' && Number.isFinite(val) ? val : fallbackY;
}

function detectImageFormatFromDataUrl(dataUrl: string): 'JPEG' | 'PNG' | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const lower = dataUrl.trim().toLowerCase();
  if (lower.startsWith('data:image/jpeg') || lower.startsWith('data:image/jpg')) return 'JPEG';
  if (lower.startsWith('data:image/png')) return 'PNG';
  return null;
}

function addSafeDataUrlImage(
  doc: jsPDF,
  dataUrl: string | undefined,
  x: number,
  y: number,
  maxW: number,
  maxH: number
): boolean {
  if (!dataUrl) return false;
  const fmt = detectImageFormatFromDataUrl(dataUrl);
  if (!fmt) return false;
  try {
    doc.addImage(dataUrl, fmt, x, y, maxW, maxH, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

function renderElementFicheBlock(
  doc: jsPDF,
  element: PdfElementFicheData,
  startY: number,
  headerOpts: {
    versionLabel: string;
    viewTitle: string;
    agendaName: string;
    editedAt: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN_X * 2;
  let y = startY;

  const estimatedBlockHeight = estimateElementFicheHeightMm(doc, element, contentWidth);
  if (y > HEADER_TOP_MARGIN + 2 && y + estimatedBlockHeight > pageHeight - FOOTER_BOTTOM_MARGIN) {
    doc.addPage();
    drawPageHeader(doc, headerOpts);
    y = HEADER_TOP_MARGIN;
  }

  const pColor = hexToRgbTuple(element.priorityColor);
  const hasPhoto = Boolean(element.photo && detectImageFormatFromDataUrl(element.photo));
  const titleWidth = hasPhoto ? contentWidth - 28 : contentWidth - 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    sanitizePdfText(`Élément #${element.id} • Date prévue : ${formatDateFR(element.date_prevue) || '-'}`),
    PAGE_MARGIN_X,
    y
  );
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(pColor[0], pColor[1], pColor[2]);
  const titleLines = doc.splitTextToSize(sanitizePdfText(element.titre || '(Sans titre)'), titleWidth);
  doc.text(titleLines, PAGE_MARGIN_X, y);

  if (hasPhoto && element.photo) {
    addSafeDataUrlImage(doc, element.photo, pageWidth - PAGE_MARGIN_X - 22, startY - 1, 22, 22);
  }

  y += titleLines.length * 4.8 + 1;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    sanitizePdfText(
      `Statut : ${element.statut || 'Active'}  |  Priorité : ${element.priorityLabel}  |  Récurrence : ${element.recurrence || 'Unique'}`
    ),
    PAGE_MARGIN_X,
    y
  );
  y += 3;

  const metaBody: RowInput[] = [
    [
      { content: 'Responsable', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      sanitizePdfText(element.responsable),
      { content: 'Demandeur', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      sanitizePdfText(element.demandeur || '-'),
    ],
    [
      { content: 'Exécutant', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      sanitizePdfText(element.executant || '-'),
      { content: 'Fournisseur', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      sanitizePdfText(element.fournisseur || '-'),
    ],
    [
      { content: 'Sous-traitant', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      sanitizePdfText(element.sous_traitant || '-'),
      { content: 'Catégories / Parent', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      sanitizePdfText(
        [element.categoriesLabel, element.parentLabel]
          .map((s) => (s || '').trim())
          .filter((s) => s && s !== '-')
          .join(' - ') || '-'
      ),
    ],
    [
      { content: 'Durée prévue', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      `${Number(element.duree_prevue) || 0} min`,
      { content: 'Durée réelle', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      `${Number(element.duree_reelle) || 0} min`,
    ],
    [
      { content: 'Description', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      { content: sanitizePdfText(element.desc || 'Aucune description'), colSpan: 3 },
    ],
    [
      { content: 'Notes', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      { content: sanitizePdfText(element.notes || 'Aucune note'), colSpan: 3 },
    ],
  ];

  autoTable(doc, {
    startY: y,
    body: metaBody,
    theme: 'grid',
    margin: {
      top: HEADER_TOP_MARGIN,
      bottom: FOOTER_BOTTOM_MARGIN,
      left: PAGE_MARGIN_X,
      right: PAGE_MARGIN_X,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: [15, 23, 42],
      cellPadding: 2.2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.18 },
      1: { cellWidth: contentWidth * 0.32 },
      2: { cellWidth: contentWidth * 0.18 },
      3: { cellWidth: contentWidth * 0.32 },
    },
    rowPageBreak: 'avoid',
    didDrawPage: () => {
      drawPageHeader(doc, headerOpts);
    },
  });

  return getLastAutoTableY(doc, y + 32) + 7;
}

export function buildPdfFromSpec(spec: PrintPdfSpec): jsPDF {
  const orientation = spec.kind === 'cal_monthly' ? 'l' : 'p';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const versionLabel = spec.versionLabel || DEFAULT_VERSION_LABEL;
  const headerOpts = {
    versionLabel,
    viewTitle: spec.viewTitle,
    agendaName: spec.agendaName,
    editedAt: spec.editedAt,
  };

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PAGE_MARGIN_X * 2;

  drawPageHeader(doc, headerOpts);

  if (spec.kind === 'list') {
    const colWidths = [22, 25, contentWidth - 22 - 25 - 22 - 28 - 19, 22, 28, 19];
    const pageHeight = doc.internal.pageSize.getHeight();
    const { headerHeightMm, rowHeightsMm } = calculateElementListContentHeightMm(doc, spec.rows, colWidths);
    const pageChunks = paginateRowsByContentHeight(spec.rows, rowHeightsMm, {
      pageHeightMm: pageHeight,
      topMarginMm: HEADER_TOP_MARGIN,
      bottomMarginMm: FOOTER_BOTTOM_MARGIN,
      headerHeightMm,
    });

    pageChunks.forEach((chunk, chunkIndex) => {
      if (chunkIndex > 0) {
        doc.addPage();
        drawPageHeader(doc, headerOpts);
      }

      const bodyRows: RowInput[] =
        chunk.rows.length === 0
          ? [
              [
                {
                  content: 'Aucun élément ne correspond à la sélection',
                  colSpan: 6,
                  styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic' },
                },
              ],
            ]
          : chunk.rows.map((r) => {
              const rgb = hexToRgbTuple(r.isNouveau ? '#b45309' : r.isVirtual ? '#06b6d4' : r.priorityColor);
              const titleText =
                sanitizePdfText(r.titre) +
                (r.isVirtual ? ' (occurrence)' : '') +
                (r.desc ? `\n${sanitizePdfText(r.desc)}` : '');
              return [
                sanitizePdfText(formatDateFR(r.date)),
                {
                  content: sanitizePdfText(r.priorityLabel),
                  styles: { textColor: rgb, fontStyle: 'bold' },
                },
                {
                  content: titleText,
                  styles: { textColor: rgb },
                },
                sanitizePdfText(r.recurrence || 'Unique'),
                sanitizePdfText(r.responsable),
                sanitizePdfText(r.statut),
              ];
            });

      autoTable(doc, {
        startY: HEADER_TOP_MARGIN,
        head: [['Date', 'Priorité', "Titre de l'élément & Description", 'Récurrence', 'Responsable', 'Statut']],
        body: bodyRows,
        theme: 'grid',
        margin: {
          top: HEADER_TOP_MARGIN,
          bottom: FOOTER_BOTTOM_MARGIN,
          left: PAGE_MARGIN_X,
          right: PAGE_MARGIN_X,
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          lineColor: [148, 163, 184],
          lineWidth: 0.25,
        },
        styles: {
          font: 'helvetica',
          fontSize: 8.5,
          cellPadding: 2.3,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        columnStyles: {
          0: { cellWidth: colWidths[0] },
          1: { cellWidth: colWidths[1] },
          2: { cellWidth: colWidths[2] },
          3: { cellWidth: colWidths[3] },
          4: { cellWidth: colWidths[4] },
          5: { cellWidth: colWidths[5] },
        },
        rowPageBreak: chunk.overflowSingleRow ? 'auto' : 'avoid',
        didDrawPage: () => {
          drawPageHeader(doc, headerOpts);
        },
      });
    });
  } else if (spec.kind === 'cal_daily') {
    const colWidths = [23, 28, contentWidth - 23 - 28 - 34, 34];
    const pageHeight = doc.internal.pageSize.getHeight();
    const headerHeightMm = estimateTableRowHeightMm(
      doc,
      [
        { text: 'Statut' },
        { text: 'Priorité' },
        { text: 'Titre & Détails' },
        { text: 'Responsable' },
      ],
      colWidths,
      { fontSizePt: 8.5, cellPaddingMm: 2.5 }
    );
    const rowHeightsMm = spec.rows.map((r) => estimateDailyRowHeightMm(doc, r, colWidths));
    const pageChunks = paginateRowsByContentHeight(spec.rows, rowHeightsMm, {
      pageHeightMm: pageHeight,
      topMarginMm: HEADER_TOP_MARGIN,
      bottomMarginMm: FOOTER_BOTTOM_MARGIN,
      headerHeightMm,
    });

    pageChunks.forEach((chunk, chunkIndex) => {
      if (chunkIndex > 0) {
        doc.addPage();
        drawPageHeader(doc, headerOpts);
      }

      const bodyRows: RowInput[] =
        chunk.rows.length === 0
          ? [
              [
                {
                  content: 'Aucun élément pour cette journée',
                  colSpan: 4,
                  styles: { halign: 'center', textColor: [100, 116, 139], fontStyle: 'italic' },
                },
              ],
            ]
          : chunk.rows.map((r) => {
              const rgb = hexToRgbTuple(r.isNouveau ? '#b45309' : r.isVirtual ? '#06b6d4' : r.priorityColor);
              const parts = [sanitizePdfText(r.titre)];
              if (r.isVirtual) parts[0] += ' (occurrence)';
              if (r.desc) parts.push(sanitizePdfText(r.desc));
              if (r.notes) parts.push(`Notes : ${sanitizePdfText(r.notes)}`);
              return [
                sanitizePdfText(r.statut),
                {
                  content: sanitizePdfText(r.priorityLabel),
                  styles: { textColor: rgb, fontStyle: 'bold' },
                },
                {
                  content: parts.join('\n'),
                  styles: { textColor: rgb },
                },
                sanitizePdfText(r.responsable),
              ];
            });

      autoTable(doc, {
        startY: HEADER_TOP_MARGIN,
        head: [['Statut', 'Priorité', 'Titre & Détails', 'Responsable']],
        body: bodyRows,
        theme: 'grid',
        margin: {
          top: HEADER_TOP_MARGIN,
          bottom: FOOTER_BOTTOM_MARGIN,
          left: PAGE_MARGIN_X,
          right: PAGE_MARGIN_X,
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          lineColor: [148, 163, 184],
          lineWidth: 0.25,
        },
        styles: {
          font: 'helvetica',
          fontSize: 8.5,
          cellPadding: 2.5,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        columnStyles: {
          0: { cellWidth: colWidths[0] },
          1: { cellWidth: colWidths[1] },
          2: { cellWidth: colWidths[2] },
          3: { cellWidth: colWidths[3] },
        },
        rowPageBreak: chunk.overflowSingleRow ? 'auto' : 'avoid',
        didDrawPage: () => {
          drawPageHeader(doc, headerOpts);
        },
      });
    });
  } else if (spec.kind === 'cal_weekly') {
    const bodyRows: RowInput[] = spec.days.map((day) => {
      const elementText =
        day.elements.length === 0
          ? 'Aucun élément'
          : day.elements
              .map((t) => {
                const tag = `${t.isNouveau ? 'Nouveau - ' : ''}${t.priorityLabel} - ${t.recurrence || 'Unique'}`;
                return `- ${sanitizePdfText(t.titre)} [${sanitizePdfText(tag)}]`;
              })
              .join('\n');
      return [
        {
          content: sanitizePdfText(day.dayLabel),
          styles: { fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
        {
          content: elementText,
          styles: day.elements.length === 0 ? { textColor: [148, 163, 184], fontStyle: 'italic' } : {},
        },
      ];
    });

    autoTable(doc, {
      startY: HEADER_TOP_MARGIN,
      head: [['Date', 'Éléments planifiés']],
      body: bodyRows,
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 3,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 42 },
        1: { cellWidth: contentWidth - 42 },
      },
      rowPageBreak: 'avoid',
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });
  } else if (spec.kind === 'cal_monthly') {
    const colW = contentWidth / 7;
    const bodyRows: RowInput[] = spec.weeks.map((week) =>
      week.map((cell) => {
        if (cell.dayNumber === null) {
          return {
            content: '',
            styles: { fillColor: [248, 250, 252] },
          };
        }
        const lines = [String(cell.dayNumber)];
        cell.elements.forEach((t) => {
          const suffix = t.isVirtual ? ' (occ.)' : '';
          lines.push(`- ${sanitizePdfText(t.titre)}${suffix}`);
        });
        return {
          content: lines.join('\n'),
          styles: { minCellHeight: 23, valign: 'top' },
        };
      })
    );

    autoTable(doc, {
      startY: HEADER_TOP_MARGIN,
      head: [spec.headers.map((h) => sanitizePdfText(h))],
      body: bodyRows,
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 1.8,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: colW },
        1: { cellWidth: colW },
        2: { cellWidth: colW },
        3: { cellWidth: colW },
        4: { cellWidth: colW },
        5: { cellWidth: colW },
        6: { cellWidth: colW },
      },
      rowPageBreak: 'avoid',
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });
  } else if (spec.kind === 'cal_annual') {
    const bodyRows: RowInput[] = spec.months.map((m) => {
      const summary =
        m.elements.length === 0
          ? 'Aucun élément planifié'
          : m.elements
              .map((t) => `- ${sanitizePdfText(formatDateFR(t.date))} : ${sanitizePdfText(t.titre)} [${sanitizePdfText(t.priorityLabel)}]`)
              .join('\n');
      return [
        {
          content: `${sanitizePdfText(m.monthName)}\n(${m.elements.length} élément(s))`,
          styles: { fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
        {
          content: summary,
          styles: m.elements.length === 0 ? { textColor: [148, 163, 184], fontStyle: 'italic' } : {},
        },
      ];
    });

    autoTable(doc, {
      startY: HEADER_TOP_MARGIN,
      head: [[`Mois (${spec.year})`, 'Éléments de la période']],
      body: bodyRows,
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 38 },
        1: { cellWidth: contentWidth - 38 },
      },
      rowPageBreak: 'avoid',
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });
  } else if (spec.kind === 'element_fiche') {
    renderElementFicheBlock(doc, spec.element, HEADER_TOP_MARGIN, headerOpts);
  } else if (spec.kind === 'person_fiche') {
    const p = spec.person;
    const bodyRows: RowInput[] = [
      [{ content: 'Identifiant', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }, `Acteur #${p.id}`],
      [{ content: 'Nom complet', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }, sanitizePdfText(p.fullName)],
      [{ content: 'Rôle', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } }, sanitizePdfText(p.role)],
      [
        { content: 'Entreprise / Service', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        sanitizePdfText(p.entreprise || '-'),
      ],
      [
        { content: 'Éléments associés', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        String(p.assignedCount),
      ],
    ];
    let tableStartY = HEADER_TOP_MARGIN;
    if (p.photo && addSafeDataUrlImage(doc, p.photo, PAGE_MARGIN_X, HEADER_TOP_MARGIN, 24, 24)) {
      tableStartY = HEADER_TOP_MARGIN + 27;
    }
    autoTable(doc, {
      startY: tableStartY,
      body: bodyRows,
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 3,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      columnStyles: {
        0: { cellWidth: 48 },
        1: { cellWidth: contentWidth - 48 },
      },
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });
  } else if (spec.kind === 'params_fiche') {
    autoTable(doc, {
      startY: HEADER_TOP_MARGIN,
      head: [['Paramètre', 'Valeur']],
      body: spec.rows.map(([k, v]) => [
        { content: sanitizePdfText(k), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        sanitizePdfText(v),
      ]),
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 2.8,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      columnStyles: {
        0: { cellWidth: 68 },
        1: { cellWidth: contentWidth - 68 },
      },
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });
  } else if (spec.kind === 'bulk_print') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("Paramètres de l'agenda", PAGE_MARGIN_X, HEADER_TOP_MARGIN);

    autoTable(doc, {
      startY: HEADER_TOP_MARGIN + 3,
      body: spec.paramsRows.map(([k, v]) => [
        { content: sanitizePdfText(k), styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
        sanitizePdfText(v),
      ]),
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.3,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      columnStyles: {
        0: { cellWidth: 65 },
        1: { cellWidth: contentWidth - 65 },
      },
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });

    doc.addPage();
    drawPageHeader(doc, headerOpts);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Annuaire complet (${spec.persons.length} personne(s))`, PAGE_MARGIN_X, HEADER_TOP_MARGIN);

    const personsBody: RowInput[] =
      spec.persons.length === 0
        ? [[{ content: 'Aucune personne enregistrée.', colSpan: 4, styles: { textColor: [100, 116, 139] } }]]
        : spec.persons.map((p) => [
            `#${p.id}`,
            sanitizePdfText(p.fullName),
            sanitizePdfText(p.role),
            `${sanitizePdfText(p.entreprise || '-')} (${p.assignedCount} élément(s))`,
          ]);

    autoTable(doc, {
      startY: HEADER_TOP_MARGIN + 3,
      head: [['ID', 'Nom complet', 'Rôle', 'Entreprise / Éléments']],
      body: personsBody,
      theme: 'grid',
      margin: {
        top: HEADER_TOP_MARGIN,
        bottom: FOOTER_BOTTOM_MARGIN,
        left: PAGE_MARGIN_X,
        right: PAGE_MARGIN_X,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
      },
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.4,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      rowPageBreak: 'avoid',
      didDrawPage: () => {
        drawPageHeader(doc, headerOpts);
      },
    });

    doc.addPage();
    drawPageHeader(doc, headerOpts);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      sanitizePdfText(`Fiches des éléments du ${formatDateFR(spec.startDate)} au ${formatDateFR(spec.endDate)} (${spec.elements.length} élément(s))`),
      PAGE_MARGIN_X,
      HEADER_TOP_MARGIN
    );

    if (spec.elements.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        sanitizePdfText(`Aucun élément planifié entre le ${formatDateFR(spec.startDate)} et le ${formatDateFR(spec.endDate)}.`),
        PAGE_MARGIN_X,
        HEADER_TOP_MARGIN + 8
      );
    } else {
      let nextY = HEADER_TOP_MARGIN + 6;
      for (const element of spec.elements) {
        nextY = renderElementFicheBlock(doc, element, nextY, headerOpts);
      }
    }
  }

  applyAllPageFooters(doc, versionLabel, spec.agendaName);
  return doc;
}

export function buildPdfFromPreviewContainer(
  containerEl: HTMLElement | null,
  meta: {
    agendaName: string;
    viewTitle: string;
    editedAt: string;
    versionLabel?: string;
  }
): jsPDF {
  const versionLabel = meta.versionLabel || DEFAULT_VERSION_LABEL;
  const doc = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const headerOpts = {
    versionLabel,
    viewTitle: meta.viewTitle,
    agendaName: meta.agendaName,
    editedAt: meta.editedAt,
  };
  drawPageHeader(doc, headerOpts);

  const tables = containerEl ? Array.from(containerEl.querySelectorAll('table')) : [];
  let currentY = HEADER_TOP_MARGIN;

  if (tables.length > 0) {
    tables.forEach((tbl, idx) => {
      if (idx > 0 && currentY > doc.internal.pageSize.getHeight() - 45) {
        doc.addPage();
        drawPageHeader(doc, headerOpts);
        currentY = HEADER_TOP_MARGIN;
      }
      autoTable(doc, {
        html: tbl,
        startY: currentY,
        theme: 'grid',
        margin: {
          top: HEADER_TOP_MARGIN,
          bottom: FOOTER_BOTTOM_MARGIN,
          left: PAGE_MARGIN_X,
          right: PAGE_MARGIN_X,
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
        },
        styles: {
          font: 'helvetica',
          fontSize: 8.5,
          cellPadding: 2.2,
          textColor: [15, 23, 42],
          overflow: 'linebreak',
        },
        rowPageBreak: 'avoid',
        didDrawPage: () => {
          drawPageHeader(doc, headerOpts);
        },
      });
      currentY = getLastAutoTableY(doc, currentY + 25) + 6;
    });
  } else {
    const rawText = sanitizePdfText(containerEl?.innerText || 'Document vide');
    const lines = doc.splitTextToSize(rawText, doc.internal.pageSize.getWidth() - PAGE_MARGIN_X * 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const pageHeight = doc.internal.pageSize.getHeight();
    lines.forEach((line: string) => {
      if (currentY > pageHeight - FOOTER_BOTTOM_MARGIN) {
        doc.addPage();
        drawPageHeader(doc, headerOpts);
        currentY = HEADER_TOP_MARGIN;
      }
      doc.text(line, PAGE_MARGIN_X, currentY);
      currentY += 4.5;
    });
  }

  applyAllPageFooters(doc, versionLabel, meta.agendaName);
  return doc;
}

export function exportPrintPreviewToPdf(params: {
  spec?: PrintPdfSpec | null;
  previewElement?: HTMLElement | null;
  agendaName: string;
  viewTitle: string;
  editedAt: string;
  dateIso: string;
}): { filename: string; pageCount: number } {
  const doc = params.spec
    ? buildPdfFromSpec(params.spec)
    : buildPdfFromPreviewContainer(params.previewElement || null, {
        agendaName: params.agendaName,
        viewTitle: params.viewTitle,
        editedAt: params.editedAt,
      });

  const filename = buildPdfExportFilename(
    params.agendaName,
    params.spec?.viewTitle || params.viewTitle,
    params.dateIso
  );
  const pageCount = doc.getNumberOfPages();
  doc.save(filename);
  return { filename, pageCount };
}

if (typeof window !== 'undefined') {
  (window as unknown as { PdfExportSync?: unknown }).PdfExportSync = {
    exportPrintPreviewToPdf,
    buildPdfFromSpec,
    buildPdfFromPreviewContainer,
    buildPdfExportFilename,
    calculateElementListContentHeightMm,
    paginateRowsByContentHeight,
    estimateElementFicheHeightMm,
    sanitizePdfText,
  };
}
