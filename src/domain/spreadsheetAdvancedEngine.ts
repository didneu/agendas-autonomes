/**
 * @file spreadsheetAdvancedEngine.ts
 * @description Moteur métier pur du Module avancé d'Import / Export Tableurs (Excel `.xlsx`/`.xls`, Google Sheets, `.csv`) — Section 9 :
 * - A. Correspondance des colonnes (Mapping lexical insensible à la casse/accents/synonymes + Profils enregistrés/renommés/supprimés).
 * - B. Gestion des colonnes excédentaires (« Ignorer cette colonne » / cases d'export) et des champs manquants
 *      (valeur fixe par défaut ou règle calculée : `today`, `increment`, `concat`).
 * - C. Résolution des clés étrangères (IDs <-> Libellés lisibles) avec création unique en lot par libellé normalisé.
 * - D. Conversion intelligente des périodicités libres françaises <-> expressions textuelles normalisées explicites,
 *      avec détection des valeurs non reconnues et correction à la volée ou valeur de repli sans bloquer l'import.
 * - E. Robustesse technique : dates `JJ/MM/AAAA`, `AAAA-MM-JJ`, `MM/JJ/AAAA` (avec levée d'ambiguïté) + numéros de série Excel 1900,
 *      détection automatique d'encodage (`UTF-8` vs `Windows-1252`/ANSI) et de séparateur (`,`, `;`, `\t`),
 *      préservation des retours à la ligne internes entre guillemets, marqueur UTF-8 BOM (`\uFEFF`),
 *      et génération d'un aperçu de 5 à 10 lignes avec badges d'alerte/création FK avant validation.
 */

import {
  type AgendaElement,
  type AgendaReferenceTables,
  type Parametres,
  type Personne,
  type RecurrenceUnit,
  type RefTableItem,
  formatDateISO,
  generatePermanentItemUid,
} from './datesAndIdentity.ts';
import {
  UTF8_BOM,
  cloneReferenceTables,
  detectCsvDelimiter,
  isEtatsModuleEnabledInSpreadsheetCtx,
  normalizeElementRecurrenceConfig,
  parseCsvWithDelimiter,
  resetElementRecurrenceToNone,
  sanitizeRefItemId,
} from './referenceTablesAndSchema.ts';
import { resolveEffectiveRecurrenceSpec } from './recurrenceMath.ts';

export const SPREADSHEET_IGNORE_COLUMN_VALUE = '__IGNORE__';

export type SpreadsheetDateOrderPreference = 'auto_dmy' | 'dmy' | 'mdy' | 'ymd';

export type MissingFieldRuleMode = 'none' | 'fixed' | 'today' | 'increment' | 'concat';

export interface MissingFieldAssignmentRule {
  mode: MissingFieldRuleMode;
  fixedValue?: string;
  incrementStart?: number;
  incrementPrefix?: string;
  concatTemplate?: string;
}

export type SpreadsheetTargetFieldKey =
  | 'titre_element'
  | 'date_prevue'
  | 'priorite'
  | 'statut'
  | 'etat'
  | 'categories'
  | 'periodicite'
  | 'duree_prevue'
  | 'duree_reelle'
  | 'parent_label'
  | 'personne_assigne'
  | 'personne_referent'
  | 'personne_executant'
  | 'personne_fournisseur'
  | 'personne_sous_traitant'
  | 'desc'
  | 'notes'
  | 'liens'
  | 'ordre';

export interface SpreadsheetFieldDefinition {
  key: SpreadsheetTargetFieldKey;
  label: string;
  defaultExportHeader: string;
  required?: boolean;
  synonyms: readonly string[];
}

export const SPREADSHEET_TARGET_FIELDS: readonly SpreadsheetFieldDefinition[] = [
  {
    key: 'titre_element',
    label: 'Titre de l’élément',
    defaultExportHeader: 'Titre',
    required: true,
    synonyms: [
      'titre',
      'titre element',
      'titre_element',
      'intitule',
      'libelle',
      'nom',
      'sujet',
      'objet',
      'element',
      'activite',
      'action',
      'title',
      'subject',
      'summary',
      'name',
    ],
  },
  {
    key: 'date_prevue',
    label: 'Date prévue / Échéance',
    defaultExportHeader: 'Date prévue',
    synonyms: [
      'date',
      'date prevue',
      'date_prevue',
      'echeance',
      'date echeance',
      'date debut',
      'debut',
      'deadline',
      'due date',
      'start date',
      'jour',
    ],
  },
  {
    key: 'priorite',
    label: 'Priorité',
    defaultExportHeader: 'Priorité',
    synonyms: ['priorite', 'priorite_id', 'prioriteid', 'urgence', 'importance', 'niveau', 'priority'],
  },
  {
    key: 'statut',
    label: 'Statut / État',
    defaultExportHeader: 'Statut',
    synonyms: ['statut', 'statut_id', 'statutid', 'etat', 'avancement', 'progression', 'status', 'state', 'fait'],
  },
  {
    key: 'categories',
    label: 'Catégorie(s)',
    defaultExportHeader: 'Catégories',
    synonyms: [
      'categorie',
      'categories',
      'categorie_ids',
      'categorieids',
      'tag',
      'tags',
      'etiquette',
      'etiquettes',
      'domaine',
      'projet',
      'category',
      'labels',
    ],
  },
  {
    key: 'periodicite',
    label: 'Périodicité / Récurrence',
    defaultExportHeader: 'Périodicité',
    synonyms: [
      'periodicite',
      'recurrence',
      'frequence',
      'repetition',
      'rythme',
      'cycle',
      'repeat',
      'frequency',
      'recurrence_unit',
    ],
  },
  {
    key: 'duree_prevue',
    label: 'Durée prévue (minutes)',
    defaultExportHeader: 'Durée (min)',
    synonyms: ['duree', 'duree prevue', 'duree_prevue', 'minutes', 'temps', 'temps prevu', 'estimation', 'duration'],
  },
  {
    key: 'duree_reelle',
    label: 'Durée réelle (minutes)',
    defaultExportHeader: 'Durée réelle (min)',
    synonyms: ['duree reelle', 'duree_reelle', 'temps reel', 'temps_reel', 'actual duration', 'actual_duration'],
  },
  {
    key: 'parent_label',
    label: 'Élément parent',
    defaultExportHeader: 'Élément parent',
    synonyms: ['parent', 'parentid', 'parent_id', 'element parent', 'sous element de', 'branche', 'dossier parent', 'rattachement'],
  },
  {
    key: 'personne_assigne',
    label: 'Personne assignée (Responsable)',
    defaultExportHeader: 'Assigné à',
    synonyms: ['assigne', 'assigne a', 'id_responsable', 'responsable', 'intervenant', 'acteur', 'assignee', 'owner'],
  },
  {
    key: 'personne_referent',
    label: 'Personne référente (Demandeur)',
    defaultExportHeader: 'Référent',
    synonyms: ['referent', 'id_demandeur', 'contact', 'commanditaire', 'client', 'demandeur', 'requester', 'reporter'],
  },
  {
    key: 'personne_executant',
    label: 'Exécutant',
    defaultExportHeader: 'Exécutant',
    synonyms: ['executant', 'id_executant', 'realisateur', 'executor'],
  },
  {
    key: 'personne_fournisseur',
    label: 'Fournisseur',
    defaultExportHeader: 'Fournisseur',
    synonyms: ['fournisseur', 'id_fournisseur', 'prestataire', 'supplier', 'vendor'],
  },
  {
    key: 'personne_sous_traitant',
    label: 'Sous-traitant',
    defaultExportHeader: 'Sous-traitant',
    synonyms: ['sous traitant', 'id_sous_traitant', 'subcontractor'],
  },
  {
    key: 'desc',
    label: 'Description',
    defaultExportHeader: 'Description',
    synonyms: ['desc', 'description', 'detail', 'details', 'resume', 'contenu'],
  },
  {
    key: 'notes',
    label: 'Notes / Commentaires',
    defaultExportHeader: 'Notes',
    synonyms: ['note', 'notes', 'commentaire', 'commentaires', 'remarque', 'remarques', 'observations'],
  },
  {
    key: 'liens',
    label: 'Lien(s) / URL',
    defaultExportHeader: 'Liens',
    synonyms: ['lien', 'liens', 'url', 'urls', 'site', 'adresse web', 'link', 'links'],
  },
  {
    key: 'ordre',
    label: 'Ordre numérique',
    defaultExportHeader: 'Ordre',
    synonyms: ['ordre', 'rang', 'position', 'numero', 'index', 'order', 'rank'],
  },
];
export const ETAT_SPREADSHEET_TARGET_FIELD: SpreadsheetFieldDefinition = {
  key: 'etat',
  label: 'État personnalisé',
  defaultExportHeader: 'État personnalisé',
  synonyms: ['etat', 'etat personnalise', 'etat_personnalise', 'etat_id', 'etatid', 'phase', 'etape'],
};

export function getSpreadsheetTargetFieldsForModules(options?: {
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
  refTables?: Partial<AgendaReferenceTables> | null;
}): readonly SpreadsheetFieldDefinition[] {
  const hasModuleContext =
    options !== undefined &&
    (options.parametres !== undefined || options.enabledModules !== undefined || options.refTables !== undefined);
  const etatsActive = hasModuleContext ? isEtatsModuleEnabledInSpreadsheetCtx(options) : false;
  if (!etatsActive) {
    return SPREADSHEET_TARGET_FIELDS;
  }
  const fields: SpreadsheetFieldDefinition[] = [];
  for (const def of SPREADSHEET_TARGET_FIELDS) {
    if (def.key === 'statut') {
      fields.push(ETAT_SPREADSHEET_TARGET_FIELD);
      fields.push({
        ...def,
        label: 'Statut système',
        synonyms: def.synonyms.filter((s) => s !== 'etat'),
      });
    } else {
      fields.push(def);
    }
  }
  return fields;
}

/**
 * Convertit un indice de colonne base-0 en désignation tableur (`0` -> `Colonne A`, `26` -> `Colonne AA`).
 */
export function buildSpreadsheetColumnLetterLabel(colIndex: number): string {
  let n = Math.max(0, Math.trunc(colIndex));
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Colonne ${letters}`;
}

export function normalizeLexicalToken(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Associe automatiquement chaque colonne détectée vers un champ interne de l'application
 * (ou `SPREADSHEET_IGNORE_COLUMN_VALUE` si aucune correspondance pertinente n'est trouvée).
 */
export function autoDetectAdvancedColumnMapping(
  sourceColumns: readonly string[],
  options?: {
    parametres?: Partial<Parametres> | null;
    enabledModules?: readonly string[] | null;
  }
): Record<string, SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE> {
  const targetDefs = getSpreadsheetTargetFieldsForModules(options);
  const result: Record<string, SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE> = {};
  const assignedFields = new Set<SpreadsheetTargetFieldKey>();

  // Passe 1 : correspondances exactes sur les synonymes normalisés
  for (const col of sourceColumns) {
    const token = normalizeLexicalToken(col);
    if (!token || /^colonne [a-z]+$/.test(token)) {
      result[col] = SPREADSHEET_IGNORE_COLUMN_VALUE;
      continue;
    }
    let matched: SpreadsheetTargetFieldKey | null = null;
    for (const def of targetDefs) {
      if (assignedFields.has(def.key)) continue;
      if (def.synonyms.some((syn) => normalizeLexicalToken(syn) === token)) {
        matched = def.key;
        break;
      }
    }
    if (matched) {
      result[col] = matched;
      assignedFields.add(matched);
    } else {
      result[col] = SPREADSHEET_IGNORE_COLUMN_VALUE;
    }
  }

  // Passe 2 : correspondances partielles (mots entiers ou inclusion lexicale) pour les colonnes non encore affectées
  for (const col of sourceColumns) {
    if (result[col] !== SPREADSHEET_IGNORE_COLUMN_VALUE) continue;
    const token = normalizeLexicalToken(col);
    if (!token || /^colonne [a-z]+$/.test(token)) continue;
    const tokenWords = new Set(token.split(' ').filter(Boolean));

    let bestField: SpreadsheetTargetFieldKey | null = null;
    let bestScore = 0;
    for (const def of targetDefs) {
      if (assignedFields.has(def.key)) continue;
      for (const syn of def.synonyms) {
        const synToken = normalizeLexicalToken(syn);
        if (!synToken || synToken.length < 3) continue;
        let score = 0;
        if (!synToken.includes(' ') && tokenWords.has(synToken)) {
          score = 0.85 + Math.min(0.14, synToken.length * 0.01);
        } else if (synToken.includes(' ') && token.includes(synToken)) {
          score = 0.9;
        } else if (token.includes(synToken) || synToken.includes(token)) {
          score = Math.min(token.length, synToken.length) / Math.max(token.length, synToken.length);
        }
        if (score > bestScore) {
          bestScore = score;
          bestField = def.key;
        }
      }
    }
    if (bestField && bestScore >= 0.45) {
      result[col] = bestField;
      assignedFields.add(bestField);
    }
  }

  return result;
}

/* ============================================================================
   A. Profils de correspondance (Mapping Profiles) réutilisables
   ============================================================================ */

export interface SpreadsheetMappingProfile {
  id: string;
  name: string;
  updatedAtIso: string;
  hasHeaders: boolean;
  dateOrder: SpreadsheetDateOrderPreference;
  columnToFieldMap: Record<string, SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE>;
  missingFieldRules: Partial<Record<SpreadsheetTargetFieldKey, MissingFieldAssignmentRule>>;
  exportSelectedFields?: SpreadsheetTargetFieldKey[];
}

export const LS_SPREADSHEET_PROFILES_KEY = 'mes_agendas_spreadsheet_mapping_profiles_v1';

export function normalizeMappingProfilesList(raw: unknown): SpreadsheetMappingProfile[] {
  if (!Array.isArray(raw)) return [];
  const validFieldKeys = new Set<string>([...SPREADSHEET_TARGET_FIELDS.map((f) => f.key), 'etat']);
  const seenIds = new Set<string>();
  const profiles: SpreadsheetMappingProfile[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = String(rec.name || '').trim();
    if (!name) continue;
    let id = String(rec.id || '').trim() || sanitizeRefItemId('prof', name, seenIds);
    if (seenIds.has(id)) {
      id = `${id}_${seenIds.size + 1}`;
    }
    seenIds.add(id);

    const rawMap = (rec.columnToFieldMap && typeof rec.columnToFieldMap === 'object'
      ? rec.columnToFieldMap
      : {}) as Record<string, unknown>;
    const cleanMap: Record<string, SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE> = {};
    for (const [col, target] of Object.entries(rawMap)) {
      const targetStr = String(target || '');
      if (targetStr === SPREADSHEET_IGNORE_COLUMN_VALUE) {
        cleanMap[col] = SPREADSHEET_IGNORE_COLUMN_VALUE;
      } else if (validFieldKeys.has(targetStr)) {
        cleanMap[col] = targetStr as SpreadsheetTargetFieldKey;
      }
    }

    const rawRules = (rec.missingFieldRules && typeof rec.missingFieldRules === 'object'
      ? rec.missingFieldRules
      : {}) as Record<string, unknown>;
    const cleanRules: Partial<Record<SpreadsheetTargetFieldKey, MissingFieldAssignmentRule>> = {};
    for (const [fKey, ruleVal] of Object.entries(rawRules)) {
      if (!validFieldKeys.has(fKey) || !ruleVal || typeof ruleVal !== 'object') continue;
      const r = ruleVal as Record<string, unknown>;
      const mode: MissingFieldRuleMode =
        r.mode === 'fixed' || r.mode === 'today' || r.mode === 'increment' || r.mode === 'concat'
          ? r.mode
          : 'none';
      if (mode !== 'none') {
        cleanRules[fKey as SpreadsheetTargetFieldKey] = {
          mode,
          fixedValue: typeof r.fixedValue === 'string' ? r.fixedValue : '',
          incrementStart: Number.isFinite(Number(r.incrementStart)) ? Math.trunc(Number(r.incrementStart)) : 1,
          incrementPrefix: typeof r.incrementPrefix === 'string' ? r.incrementPrefix : '',
          concatTemplate: typeof r.concatTemplate === 'string' ? r.concatTemplate : '',
        };
      }
    }

    const dateOrderRaw = String(rec.dateOrder || 'auto_dmy');
    const dateOrder: SpreadsheetDateOrderPreference =
      dateOrderRaw === 'dmy' || dateOrderRaw === 'mdy' || dateOrderRaw === 'ymd' ? dateOrderRaw : 'auto_dmy';

    const exportSelectedFields = Array.isArray(rec.exportSelectedFields)
      ? (rec.exportSelectedFields.filter((k) => validFieldKeys.has(String(k))) as SpreadsheetTargetFieldKey[])
      : undefined;

    profiles.push({
      id,
      name,
      updatedAtIso: typeof rec.updatedAtIso === 'string' && rec.updatedAtIso ? rec.updatedAtIso : new Date().toISOString(),
      hasHeaders: rec.hasHeaders !== false,
      dateOrder,
      columnToFieldMap: cleanMap,
      missingFieldRules: cleanRules,
      exportSelectedFields,
    });
  }

  return profiles;
}

export function upsertMappingProfile(
  profiles: readonly SpreadsheetMappingProfile[],
  draft: Omit<SpreadsheetMappingProfile, 'id' | 'updatedAtIso'> & { id?: string }
): { profiles: SpreadsheetMappingProfile[]; saved: SpreadsheetMappingProfile } {
  const list = normalizeMappingProfilesList(profiles);
  const cleanName = String(draft.name || '').trim() || 'Profil sans nom';
  const nowIso = new Date().toISOString();
  const existingIdx = draft.id
    ? list.findIndex((p) => p.id === draft.id)
    : list.findIndex((p) => p.name.toLowerCase() === cleanName.toLowerCase());

  if (existingIdx >= 0) {
    const updated: SpreadsheetMappingProfile = {
      ...list[existingIdx],
      ...draft,
      id: list[existingIdx].id,
      name: cleanName,
      updatedAtIso: nowIso,
    };
    list[existingIdx] = updated;
    return { profiles: list, saved: updated };
  }

  const usedIds = new Set(list.map((p) => p.id));
  const created: SpreadsheetMappingProfile = {
    ...draft,
    id: draft.id && !usedIds.has(draft.id) ? draft.id : sanitizeRefItemId('prof', cleanName, usedIds),
    name: cleanName,
    updatedAtIso: nowIso,
  };
  list.push(created);
  return { profiles: list, saved: created };
}

export function renameMappingProfile(
  profiles: readonly SpreadsheetMappingProfile[],
  profileId: string,
  newName: string
): SpreadsheetMappingProfile[] {
  const cleanName = String(newName || '').trim();
  if (!cleanName) return normalizeMappingProfilesList(profiles);
  return normalizeMappingProfilesList(profiles).map((p) =>
    p.id === profileId ? { ...p, name: cleanName, updatedAtIso: new Date().toISOString() } : p
  );
}

export function deleteMappingProfile(
  profiles: readonly SpreadsheetMappingProfile[],
  profileId: string
): SpreadsheetMappingProfile[] {
  return normalizeMappingProfilesList(profiles).filter((p) => p.id !== profileId);
}

/* ============================================================================
   D. Conversion intelligente des périodicités (Texte libre <-> Couple structuré)
   ============================================================================ */

export interface ParsedPeriodicityResult {
  recognized: boolean;
  isRecurring: boolean;
  unit: RecurrenceUnit;
  frequency: number;
  interval: number;
  normalizedLabel: string;
  rawInput: string;
}

const WORD_NUMBERS_FR: Record<string, number> = {
  un: 1,
  une: 1,
  one: 1,
  deux: 2,
  two: 2,
  trois: 3,
  three: 3,
  quatre: 4,
  four: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  vingt: 20,
  trente: 30,
};

function parseSmallNumberToken(tok: string | undefined): number | null {
  if (!tok) return null;
  const clean = tok.trim().toLowerCase();
  if (/^\d+$/.test(clean)) {
    const n = Number(clean);
    return n > 0 ? n : null;
  }
  return WORD_NUMBERS_FR[clean] ?? null;
}

function parseUnitToken(rawUnit: string): RecurrenceUnit | null {
  const u = normalizeLexicalToken(rawUnit);
  if (!u) return null;
  if (/^(j|jr|jrs|jour|jours|day|days|quotidien|quotidienne)$/.test(u)) return 'jour';
  if (/^(s|sem|sems|semaine|semaines|hebdo|hebdomadaire|wk|week|weeks)$/.test(u)) return 'semaine';
  if (/^(m|mois|mensuel|mensuelle|month|months)$/.test(u)) return 'mois';
  if (/^(a|an|ans|annee|annees|annuel|annuelle|yr|year|years)$/.test(u)) return 'annee';
  return null;
}

/**
 * Formate un triplet `(frequency, unit, interval, isRecurring)` en expression française explicite normalisée
 * (ex. : « Ponctuel », « Tous les jours », « 2 fois par semaine », « Tous les 2 mois », « 2 fois tous les 3 mois »).
 */
export function formatExplicitSpreadsheetPeriodicity(spec: {
  isRecurring: boolean;
  unit: RecurrenceUnit;
  frequency: number;
  interval: number;
}): string {
  if (!spec.isRecurring || spec.unit === 'aucune') {
    return 'Ponctuel';
  }
  const freq = Math.max(1, Math.trunc(spec.frequency || 1));
  const interval = Math.max(1, Math.trunc(spec.interval || 1));
  const unitSingular: Record<Exclude<RecurrenceUnit, 'aucune'>, string> = {
    jour: 'jour',
    semaine: 'semaine',
    mois: 'mois',
    annee: 'an',
  };
  const unitPlural: Record<Exclude<RecurrenceUnit, 'aucune'>, string> = {
    jour: 'jours',
    semaine: 'semaines',
    mois: 'mois',
    annee: 'ans',
  };
  const uSing = unitSingular[spec.unit];
  const uPlur = unitPlural[spec.unit];
  const determinerPlur = spec.unit === 'semaine' ? 'toutes les' : 'tous les';

  if (freq === 1 && interval === 1) {
    return `1 fois par ${uSing}`;
  }
  if (freq === 1 && interval > 1) {
    return `${determinerPlur.charAt(0).toUpperCase() + determinerPlur.slice(1)} ${interval} ${uPlur}`;
  }
  if (freq > 1 && interval === 1) {
    return `${freq} fois par ${uSing}`;
  }
  return `${freq} fois ${determinerPlur} ${interval} ${uPlur}`;
}

/**
 * Analyseur syntaxique traduisant les expressions textuelles libres et abréviations courantes
 * (ex. : « quotidien », « hebdomadaire », « mensuel », « annuel », « ponctuel », « 1x/sem »,
 * « 2 x par 2 mois », « 4 fois par an », « 3x/jour », « tous les 15 jours », « trimestriel », « bimensuel »)
 * vers le modèle structuré `(frequency, unit, interval)` de l'application.
 */
export function parseSpreadsheetPeriodicityText(rawText: string | null | undefined): ParsedPeriodicityResult {
  const rawInput = String(rawText ?? '').trim();
  if (!rawInput) {
    return {
      recognized: true,
      isRecurring: false,
      unit: 'aucune',
      frequency: 1,
      interval: 1,
      normalizedLabel: 'Ponctuel',
      rawInput,
    };
  }

  const norm = normalizeLexicalToken(rawInput);

  // 1. Expressions ponctuelles / sans récurrence
  if (
    /^(aucun|aucune|non|ponctuel|ponctuelle|unique|sans|sans periodicite|sans recurrence|une seule fois|jamais|none|once|0)$/.test(
      norm
    )
  ) {
    return {
      recognized: true,
      isRecurring: false,
      unit: 'aucune',
      frequency: 1,
      interval: 1,
      normalizedLabel: 'Ponctuel',
      rawInput,
    };
  }

  const buildResult = (unit: Exclude<RecurrenceUnit, 'aucune'>, frequency: number, interval: number): ParsedPeriodicityResult => {
    const f = Math.max(1, Math.min(366, Math.trunc(frequency)));
    const iv = Math.max(1, Math.min(366, Math.trunc(interval)));
    return {
      recognized: true,
      isRecurring: true,
      unit,
      frequency: f,
      interval: iv,
      normalizedLabel: formatExplicitSpreadsheetPeriodicity({
        isRecurring: true,
        unit,
        frequency: f,
        interval: iv,
      }),
      rawInput,
    };
  };

  // 2. Adjectifs calendaires directs (avec ou sans trait d'union)
  if (/^(quotidien|quotidienne|quotidiennement|journalier|journaliere|chaque jour|tous les jours|par jour|daily)$/.test(norm)) {
    return buildResult('jour', 1, 1);
  }
  if (/^(hebdo|hebdomadaire|hebdomadairement|chaque semaine|toutes les semaines|par semaine|weekly)$/.test(norm)) {
    return buildResult('semaine', 1, 1);
  }
  if (/^(bihebdomadaire|bi hebdomadaire|bihebdo|bi hebdo)$/.test(norm)) {
    return buildResult('semaine', 2, 1);
  }
  if (/^(quinzaine|par quinzaine|toutes les deux semaines|toutes les 2 semaines)$/.test(norm)) {
    return buildResult('semaine', 1, 2);
  }
  if (/^(mensuel|mensuelle|mensuellement|chaque mois|tous les mois|par mois|monthly)$/.test(norm)) {
    return buildResult('mois', 1, 1);
  }
  if (/^(bimensuel|bimensuelle|bi mensuel|bi mensuelle)$/.test(norm)) {
    return buildResult('mois', 2, 1);
  }
  if (/^(bimestriel|bimestrielle|bi mestriel|bi mestrielle)$/.test(norm)) {
    return buildResult('mois', 1, 2);
  }
  if (/^(trimestriel|trimestrielle|par trimestre|chaque trimestre|quarterly)$/.test(norm)) {
    return buildResult('mois', 1, 3);
  }
  if (/^(semestriel|semestrielle|par semestre|chaque semestre)$/.test(norm)) {
    return buildResult('mois', 1, 6);
  }
  if (/^(annuel|annuelle|annuellement|chaque annee|chaque an|tous les ans|toutes les annees|par an|yearly|annual)$/.test(norm)) {
    return buildResult('annee', 1, 1);
  }
  if (/^(biannuel|biannuelle|bi annuel|bi annuelle)$/.test(norm)) {
    return buildResult('annee', 2, 1);
  }
  if (/^(bisannuel|bisannuelle|bis annuel|bis annuelle)$/.test(norm)) {
    return buildResult('annee', 1, 2);
  }

  // 3. Motifs compacts et développés : "2 x par 2 mois", "1x/sem", "3x/jour", "4 fois par an", "2x/2mois", "2 fois tous les 3 mois"
  const compactSource = rawInput
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  const numWordPat = 'un|une|one|deux|two|trois|three|quatre|four|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente';
  const freqIntervalRegex = new RegExp(
    `^(\\d+|${numWordPat})\\s*(?:x|fois)\\s*(?:\\/|par\\s+tous\\s+les|par\\s+toutes\\s+les|par|tous\\s+les|toutes\\s+les|chaque|aux)?\\s*(?:(\\d+)\\s*|(${numWordPat})\\s+)?([a-z]+)\\.?$`
  );
  const mFreq = freqIntervalRegex.exec(compactSource);
  if (mFreq) {
    const freq = parseSmallNumberToken(mFreq[1]);
    const intervalTok = mFreq[2] || mFreq[3];
    const interval = intervalTok ? parseSmallNumberToken(intervalTok) : 1;
    const unit = parseUnitToken(mFreq[4]);
    if (freq && interval && unit && unit !== 'aucune') {
      return buildResult(unit, freq, interval);
    }
  }

  // 4. Motifs d'intervalle : "tous les 15 jours", "tous les 15j", "toutes les 3 semaines", "chaque 2 mois", "aux 2 ans", "/semaine", "15 jours"
  const everyIntervalRegex = new RegExp(
    `^(?:tous\\s+les|toutes\\s+les|chaque|par|aux|\\/|every)\\s*(?:(\\d+)\\s*|(${numWordPat})\\s+)?([a-z]+)\\.?$`
  );
  const mEvery = everyIntervalRegex.exec(compactSource);
  if (mEvery) {
    const intervalTok = mEvery[1] || mEvery[2];
    const interval = intervalTok ? parseSmallNumberToken(intervalTok) : 1;
    const unit = parseUnitToken(mEvery[3]);
    if (interval && unit && unit !== 'aucune') {
      return buildResult(unit, 1, interval);
    }
  }

  const bareNumberUnitRegex = new RegExp(`^(?:(\\d+)\\s*|(${numWordPat})\\s+)([a-z]+)\\.?$`);
  const mBareNum = bareNumberUnitRegex.exec(compactSource);
  if (mBareNum) {
    const interval = parseSmallNumberToken(mBareNum[1] || mBareNum[2]);
    const unit = parseUnitToken(mBareNum[3]);
    if (interval && unit && unit !== 'aucune') {
      return buildResult(unit, 1, interval);
    }
  }

  // 5. Unité seule explicite : "jour", "semaine", "mois", "annee"
  const bareUnit = parseUnitToken(compactSource);
  if (bareUnit && bareUnit !== 'aucune') {
    return buildResult(bareUnit, 1, 1);
  }

  return {
    recognized: false,
    isRecurring: false,
    unit: 'aucune',
    frequency: 1,
    interval: 1,
    normalizedLabel: 'Non reconnue',
    rawInput,
  };
}

/* ============================================================================
   E. Robustesse technique : Encodage CSV, Séparateurs et Dates flexibles
   ============================================================================ */

export interface DecodedCsvTextResult {
  text: string;
  encoding: 'utf-8' | 'windows-1252';
  delimiter: ',' | ';' | '\t';
  hadBom: boolean;
}

function isValidUtf8Bytes(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (b0 <= 0x7f) {
      i++;
      continue;
    }
    if (b0 >= 0xc2 && b0 <= 0xdf) {
      if (i + 1 >= bytes.length || (bytes[i + 1] & 0xc0) !== 0x80) return false;
      i += 2;
      continue;
    }
    if (b0 >= 0xe0 && b0 <= 0xef) {
      if (
        i + 2 >= bytes.length ||
        (bytes[i + 1] & 0xc0) !== 0x80 ||
        (bytes[i + 2] & 0xc0) !== 0x80
      ) {
        return false;
      }
      if (b0 === 0xe0 && bytes[i + 1] < 0xa0) return false;
      if (b0 === 0xed && bytes[i + 1] >= 0xa0) return false;
      i += 3;
      continue;
    }
    if (b0 >= 0xf0 && b0 <= 0xf4) {
      if (
        i + 3 >= bytes.length ||
        (bytes[i + 1] & 0xc0) !== 0x80 ||
        (bytes[i + 2] & 0xc0) !== 0x80 ||
        (bytes[i + 3] & 0xc0) !== 0x80
      ) {
        return false;
      }
      if (b0 === 0xf0 && bytes[i + 1] < 0x90) return false;
      if (b0 === 0xf4 && bytes[i + 1] > 0x8f) return false;
      i += 4;
      continue;
    }
    return false;
  }
  return true;
}

/**
 * Décode automatiquement un fichier CSV binaire en détectant `UTF-8` (avec ou sans BOM)
 * ou `Windows-1252` (ANSI occidental d'Excel), ainsi que son délimiteur (`,`, `;`, `\t`).
 */
const CP1252_HIGH_MAP: Record<number, number> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};

function decodeWindows1252Fallback(bytes: Uint8Array): string {
  try {
    return new TextDecoder('windows-1252').decode(bytes);
  } catch {
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      const cp = b >= 0x80 && b <= 0x9f ? CP1252_HIGH_MAP[b] ?? b : b;
      out += String.fromCharCode(cp);
    }
    return out;
  }
}

export function decodeSpreadsheetCsvBytes(bytes: Uint8Array): DecodedCsvTextResult {
  if (!bytes || bytes.length === 0) {
    return { text: '', encoding: 'utf-8', delimiter: ';', hadBom: false };
  }

  const hadUtf8Bom =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const payload = hadUtf8Bom ? bytes.subarray(3) : bytes;

  let text = '';
  let encoding: 'utf-8' | 'windows-1252' = 'utf-8';
  if (hadUtf8Bom) {
    text = new TextDecoder('utf-8').decode(payload);
    encoding = 'utf-8';
  } else if (isValidUtf8Bytes(payload)) {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(payload);
      encoding = 'utf-8';
    } catch {
      text = decodeWindows1252Fallback(payload);
      encoding = 'windows-1252';
    }
  } else {
    text = decodeWindows1252Fallback(payload);
    encoding = 'windows-1252';
  }

  if (text.startsWith(UTF8_BOM)) {
    text = text.slice(UTF8_BOM.length);
  }
  const rawDelim = detectCsvDelimiter(text);
  const delimiter: ',' | ';' | '\t' =
    rawDelim === ',' || rawDelim === '\t' ? rawDelim : ';';
  return {
    text,
    encoding,
    delimiter,
    hadBom: hadUtf8Bom,
  };
}

/**
 * Parse une grille brute de cellules CSV (tableau 2D de chaînes) en préservant les sauts de ligne
 * internes aux cellules encadrées par des guillemets, en appliquant `trim()` aux extrémités de chaque cellule
 * et en filtrant les lignes intégralement vides.
 */
export function parseRawCsvMatrix(rawCsvText: string, explicitDelimiter?: ',' | ';' | '\t'): {
  rows: string[][];
  delimiter: ',' | ';' | '\t';
} {
  if (!rawCsvText || !rawCsvText.trim()) {
    return { rows: [], delimiter: explicitDelimiter || ';' };
  }
  const clean = rawCsvText.startsWith(UTF8_BOM) ? rawCsvText.slice(UTF8_BOM.length) : rawCsvText;
  const rawDelim = detectCsvDelimiter(clean);
  const delimiter: ',' | ';' | '\t' =
    explicitDelimiter || (rawDelim === ',' || rawDelim === '\t' ? rawDelim : ';');

  // Construire la matrice brute via automate RFC 4180 (respectant strictement les retours à la ligne entre "...")
  const matrix: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = i + 1 < clean.length ? clean[i + 1] : '';

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
      continue;
    }
    if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        matrix.push(currentRow);
      }
      currentRow = [];
      i++;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((cell) => cell.length > 0)) {
        matrix.push(currentRow);
      }
      currentRow = [];
      continue;
    }
    currentCell += ch;
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      matrix.push(currentRow);
    }
  }

  // Fallback de sécurité si parseCsvWithDelimiter était attendu
  void parseCsvWithDelimiter;
  return { rows: matrix, delimiter };
}

/**
 * Transforme une matrice 2D (issue de CSV ou d'une feuille Excel) en colonnes nommées et objets lignes,
 * selon que la 1ère ligne contient des en-têtes (`hasHeaders = true`) ou directement des données (`Colonne A`, `Colonne B`…).
 */
export function buildColumnsAndRowObjectsFromMatrix(
  matrix: readonly (readonly unknown[])[],
  hasHeaders: boolean
): {
  columns: string[];
  rows: Record<string, unknown>[];
} {
  const nonEmptyRows: string[][] = [];
  let maxCols = 0;

  for (const rawRow of matrix) {
    if (!Array.isArray(rawRow)) continue;
    const stringCells = rawRow.map((cell) => {
      if (cell === null || cell === undefined) return '';
      if (cell instanceof Date && !isNaN(cell.getTime())) {
        return formatDateISO(cell);
      }
      return String(cell).replace(/\r\n/g, '\n').trim();
    });
    if (stringCells.some((c) => c.length > 0)) {
      nonEmptyRows.push(stringCells);
      if (stringCells.length > maxCols) maxCols = stringCells.length;
    }
  }

  if (nonEmptyRows.length === 0 || maxCols === 0) {
    return { columns: [], rows: [] };
  }

  let columns: string[] = [];
  let dataStartIndex = 0;

  if (hasHeaders) {
    const headerCells = nonEmptyRows[0];
    const usedHeaders = new Set<string>();
    for (let c = 0; c < maxCols; c++) {
      const base = (headerCells[c] || '').replace(/\s+/g, ' ').trim() || buildSpreadsheetColumnLetterLabel(c);
      let unique = base;
      let suffix = 2;
      while (usedHeaders.has(unique.toLowerCase())) {
        unique = `${base} (${suffix++})`;
      }
      usedHeaders.add(unique.toLowerCase());
      columns.push(unique);
    }
    dataStartIndex = 1;
  } else {
    for (let c = 0; c < maxCols; c++) {
      columns.push(buildSpreadsheetColumnLetterLabel(c));
    }
    dataStartIndex = 0;
  }

  const rows: Record<string, unknown>[] = [];
  for (let r = dataStartIndex; r < nonEmptyRows.length; r++) {
    const cells = nonEmptyRows[r];
    if (!cells.some((c) => c.length > 0)) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < columns.length; c++) {
      obj[columns[c]] = cells[c] ?? '';
    }
    rows.push(obj);
  }

  return { columns, rows };
}

export interface ParsedSpreadsheetDateResult {
  isoDate: string;
  valid: boolean;
  ambiguous: boolean;
  rawInput: string;
  timeHHMM?: string;
}

function isValidYmdComponents(year: number, month: number, day: number): boolean {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return false;
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function formatValidYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Convertit une date tableur (`AAAA-MM-JJ`, `JJ/MM/AAAA`, `MM/JJ/AAAA`, avec heure optionnelle,
 * ou numéro séquentiel Excel époque 1900 y compris le jour fictif 60 = `29/02/1900` et les fractions d'heures en UTC pur)
 * vers `YYYY-MM-DD`, en indiquant si la date était ambiguë (`04/05/2026`).
 */
export function parseFlexibleSpreadsheetDate(
  rawVal: unknown,
  preference: SpreadsheetDateOrderPreference = 'auto_dmy'
): ParsedSpreadsheetDateResult {
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return { isoDate: '', valid: true, ambiguous: false, rawInput: '' };
  }

  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    return {
      isoDate: formatDateISO(rawVal),
      valid: true,
      ambiguous: false,
      rawInput: formatDateISO(rawVal),
    };
  }

  const rawInput = String(rawVal).trim();
  if (!rawInput) {
    return { isoDate: '', valid: true, ambiguous: false, rawInput: '' };
  }

  // 1. Numéro de série Excel époque 1900 (ex. 1, 60 = 29/02/1900 Lotus 1-2-3, 46113 ou 46113.75) en UTC pur
  if (typeof rawVal === 'number' || /^\d{1,7}(?:[.,]\d+)?$/.test(rawInput)) {
    const serial = typeof rawVal === 'number' ? rawVal : Number(rawInput.replace(',', '.'));
    if (Number.isFinite(serial) && serial >= 1 && serial < 2958465) {
      const totalSeconds = Math.round(serial * 86400);
      const wholeDays = Math.floor(totalSeconds / 86400);
      const daySeconds = totalSeconds % 86400;
      // Correction du décalage historique Lotus 1-2-3 / Excel 1900 (n° de série 60 = 29/02/1900 inexistant -> ramené au 28/02/1900 sans décaler le 01/03/1900 = 61)
      const adjustedDays = wholeDays >= 60 ? wholeDays - 1 : wholeDays;
      const excelEpochUtc = Date.UTC(1899, 11, 31);
      const d = new Date(excelEpochUtc + adjustedDays * 86_400_000);
      const hh = Math.floor(daySeconds / 3600);
      const mm = Math.floor((daySeconds % 3600) / 60);
      const timeHHMM =
        daySeconds > 0
          ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
          : undefined;
      return {
        isoDate: formatValidYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()),
        valid: true,
        ambiguous: false,
        rawInput,
        ...(timeHHMM ? { timeHHMM } : {}),
      };
    }
  }

  // Retirer une éventuelle partie horaire ("2026-04-15 14:30:00" ou "15/04/2026T09:00")
  const parts = rawInput.split(/[T\s]+/);
  const datePart = parts[0].trim();
  const timeMatch = parts[1] ? /^(\d{1,2}):(\d{2})/.exec(parts[1].trim()) : null;
  const parsedTimeHHMM =
    timeMatch && Number(timeMatch[1]) <= 23 && Number(timeMatch[2]) <= 59
      ? `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2]}`
      : undefined;

  // 2. Format ISO AAAA-MM-JJ ou AAAA/MM/JJ
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(datePart);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidYmdComponents(y, m, d)) {
      return {
        isoDate: formatValidYmd(y, m, d),
        valid: true,
        ambiguous: false,
        rawInput,
        ...(parsedTimeHHMM ? { timeHHMM: parsedTimeHHMM } : {}),
      };
    }
    return { isoDate: '', valid: false, ambiguous: false, rawInput };
  }

  // 3. Formats JJ/MM/AAAA ou MM/JJ/AAAA (année sur 2 ou 4 chiffres)
  const slashMatch = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(datePart);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) {
      y += y >= 70 ? 1900 : 2000;
    }

    const canBeDmy = isValidYmdComponents(y, p2, p1);
    const canBeMdy = isValidYmdComponents(y, p1, p2);

    if (canBeDmy && !canBeMdy) {
      return {
        isoDate: formatValidYmd(y, p2, p1),
        valid: true,
        ambiguous: false,
        rawInput,
        ...(parsedTimeHHMM ? { timeHHMM: parsedTimeHHMM } : {}),
      };
    }
    if (!canBeDmy && canBeMdy) {
      return {
        isoDate: formatValidYmd(y, p1, p2),
        valid: true,
        ambiguous: false,
        rawInput,
        ...(parsedTimeHHMM ? { timeHHMM: parsedTimeHHMM } : {}),
      };
    }
    if (canBeDmy && canBeMdy) {
      const ambiguous = p1 !== p2;
      if (preference === 'mdy') {
        return {
          isoDate: formatValidYmd(y, p1, p2),
          valid: true,
          ambiguous,
          rawInput,
          ...(parsedTimeHHMM ? { timeHHMM: parsedTimeHHMM } : {}),
        };
      }
      return {
        isoDate: formatValidYmd(y, p2, p1),
        valid: true,
        ambiguous,
        rawInput,
        ...(parsedTimeHHMM ? { timeHHMM: parsedTimeHHMM } : {}),
      };
    }
  }

  return { isoDate: '', valid: false, ambiguous: false, rawInput };
}

/**
 * Analyse l'intégralité de la colonne de dates pour détecter automatiquement si les dates suivent `MM/JJ/AAAA`
 * (second segment > 12) ou `JJ/MM/AAAA` (premier segment > 12), ou si toutes les valeurs sont `<= 12` (ambiguës).
 */
export function detectDateOrderHintFromSample(
  rows: readonly Record<string, unknown>[],
  dateColumnName: string | null
): {
  suggestedPreference: SpreadsheetDateOrderPreference;
  hasAmbiguousDates: boolean;
  resolvedUnambiguouslyByColumn: boolean;
} {
  if (!dateColumnName) {
    return {
      suggestedPreference: 'auto_dmy',
      hasAmbiguousDates: false,
      resolvedUnambiguouslyByColumn: false,
    };
  }
  let mdyOnlyCount = 0;
  let dmyOnlyCount = 0;
  let ambiguousCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const raw = String(rows[i]?.[dateColumnName] ?? '').trim();
    if (!raw) continue;
    const datePart = raw.split(/[T\s]+/)[0];
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(datePart);
    if (!m) continue;
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    if (p1 > 12 && p2 >= 1 && p2 <= 12) dmyOnlyCount++;
    else if (p2 > 12 && p1 >= 1 && p1 <= 12) mdyOnlyCount++;
    else if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 12 && p1 !== p2) ambiguousCount++;
  }

  if (mdyOnlyCount > 0 && dmyOnlyCount === 0) {
    return {
      suggestedPreference: 'mdy',
      hasAmbiguousDates: false,
      resolvedUnambiguouslyByColumn: true,
    };
  }
  if (dmyOnlyCount > 0 && mdyOnlyCount === 0) {
    return {
      suggestedPreference: 'dmy',
      hasAmbiguousDates: false,
      resolvedUnambiguouslyByColumn: true,
    };
  }
  return {
    suggestedPreference: 'dmy',
    hasAmbiguousDates: ambiguousCount > 0,
    resolvedUnambiguouslyByColumn: false,
  };
}

/* ============================================================================
   B, C, D, E. Transformation complète, Résolution FK en lot & Prévisualisation
   ============================================================================ */

export interface SpreadsheetPreviewBadge {
  kind: 'fk_create' | 'periodicity_unrecognized' | 'date_error' | 'date_ambiguous' | 'computed';
  label: string;
}

export interface SpreadsheetPreviewRow {
  rowNumber: number;
  titre: string;
  datePrevue: string;
  prioriteLabel: string;
  statutLabel: string;
  etatLabel?: string;
  categoriesLabel: string;
  periodiciteLabel: string;
  rawPeriodicite: string;
  periodicityUnrecognized: boolean;
  badges: SpreadsheetPreviewBadge[];
}

export interface UnrecognizedPeriodicityOverride {
  mode: 'ponctuel' | 'custom';
  unit?: Exclude<RecurrenceUnit, 'aucune'>;
  frequency?: number;
  interval?: number;
}

export interface ExecuteAdvancedSpreadsheetImportOptions {
  rows: readonly Record<string, unknown>[];
  columnToFieldMap: Record<string, SpreadsheetTargetFieldKey | typeof SPREADSHEET_IGNORE_COLUMN_VALUE>;
  missingFieldRules?: Partial<Record<SpreadsheetTargetFieldKey, MissingFieldAssignmentRule>>;
  dateOrder?: SpreadsheetDateOrderPreference;
  existingElements?: readonly AgendaElement[];
  existingRefTables?: AgendaReferenceTables;
  existingPersonnes?: readonly Personne[];
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
  todayIso?: string;
  periodicityOverrides?: Record<string, UnrecognizedPeriodicityOverride>;
  defaultFallbackPeriodicity?: UnrecognizedPeriodicityOverride;
  previewRowLimit?: number;
}

export interface AdvancedSpreadsheetImportResult {
  elements: AgendaElement[];
  refTables: AgendaReferenceTables;
  personnes: Personne[];
  createdForeignKeys: Array<{ table: 'priorites' | 'statuts' | 'categories' | 'etats' | 'personnes'; label: string; id: string }>;
  unrecognizedPeriodicities: string[];
  dateFormatErrorsCount: number;
  ambiguousDatesCount: number;
  previewRows: SpreadsheetPreviewRow[];
}

const AUTO_REF_PALETTE = [
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
  '#4F46E5',
  '#EA580C',
];

function normalizeFkLookupKey(label: string): string {
  return String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function evaluateMissingFieldRule(
  rule: MissingFieldAssignmentRule | undefined,
  rowIndexZeroBased: number,
  rawRow: Record<string, unknown>,
  todayIso: string
): { value: string; applied: boolean } {
  if (!rule || rule.mode === 'none') {
    return { value: '', applied: false };
  }
  if (rule.mode === 'fixed') {
    const v = String(rule.fixedValue ?? '').trim();
    return { value: v, applied: v.length > 0 };
  }
  if (rule.mode === 'today') {
    return { value: todayIso, applied: true };
  }
  if (rule.mode === 'increment') {
    const start = Number.isFinite(Number(rule.incrementStart)) ? Math.trunc(Number(rule.incrementStart)) : 1;
    const prefix = String(rule.incrementPrefix ?? '');
    return { value: `${prefix}${start + rowIndexZeroBased}`, applied: true };
  }
  if (rule.mode === 'concat') {
    const tpl = String(rule.concatTemplate ?? '').trim();
    if (!tpl) return { value: '', applied: false };
    const rendered = tpl
      .replace(/\{([^}]+)\}/g, (_m, colName: string) => {
        const targetKey = colName.trim().toLowerCase();
        for (const [k, v] of Object.entries(rawRow)) {
          if (k.trim().toLowerCase() === targetKey) {
            return String(v ?? '').trim();
          }
        }
        return '';
      })
      .replace(/\s+-\s*$/, '')
      .replace(/^\s*-\s+/, '')
      .trim();
    return { value: rendered, applied: rendered.length > 0 };
  }
  return { value: '', applied: false };
}

/**
 * Exécute la transformation complète d'import tableur (ou sa simulation de prévisualisation) :
 * - Ignore les colonnes marquées `SPREADSHEET_IGNORE_COLUMN_VALUE`.
 * - Applique les règles de champs manquants (valeur fixe, date du jour, incrément, concaténation).
 * - Résout les clés étrangères (`priorites`, `statuts`, `categories`, `personnes`, `parentId`) en ne créant
 *   qu'une seule entrée par libellé inédit sur tout le lot.
 * - Convertit les périodicités textuelles françaises (avec prise en charge des corrections à la volée).
 * - Génère l'aperçu des `previewRowLimit` (5 à 10) premières lignes avec badges d'alerte/création FK.
 */
export function transformAdvancedSpreadsheetImport(
  options: ExecuteAdvancedSpreadsheetImportOptions
): AdvancedSpreadsheetImportResult {
  const todayIso =
    typeof options.todayIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.todayIso)
      ? options.todayIso
      : formatDateISO(new Date());
  const datePref: SpreadsheetDateOrderPreference = options.dateOrder || 'auto_dmy';
  const previewLimit = Math.max(5, Math.min(20, options.previewRowLimit ?? 8));

  const refTables = cloneReferenceTables(options.existingRefTables);
  const hasExplicitModuleCtx =
    options.parametres !== undefined || options.enabledModules !== undefined;
  const etatsActive = hasExplicitModuleCtx
    ? isEtatsModuleEnabledInSpreadsheetCtx({
        parametres: options.parametres,
        enabledModules: options.enabledModules,
      })
    : Array.isArray(refTables.etats);
  if (!etatsActive) {
    delete refTables.etats;
  } else if (!Array.isArray(refTables.etats)) {
    refTables.etats = [];
  }

  const personnes: Personne[] = (options.existingPersonnes || []).map((p) => ({ ...p }));
  const createdForeignKeys: Array<{
    table: 'priorites' | 'statuts' | 'categories' | 'etats' | 'personnes';
    label: string;
    id: string;
  }> = [];

  // Index de résolution insensible à la casse et aux espaces superflus (création unique en lot)
  const prioByKey = new Map<string, RefTableItem>();
  const prioIds = new Set<string>();
  for (const item of refTables.priorites) {
    prioIds.add(item.id);
    prioByKey.set(normalizeFkLookupKey(item.nom), item);
    prioByKey.set(normalizeFkLookupKey(item.id), item);
  }

  const statByKey = new Map<string, RefTableItem>();
  const statIds = new Set<string>();
  for (const item of refTables.statuts) {
    statIds.add(item.id);
    statByKey.set(normalizeFkLookupKey(item.nom), item);
    statByKey.set(normalizeFkLookupKey(item.id), item);
  }

  const catByKey = new Map<string, RefTableItem>();
  const catIds = new Set<string>();
  for (const item of refTables.categories) {
    catIds.add(item.id);
    catByKey.set(normalizeFkLookupKey(item.nom), item);
    catByKey.set(normalizeFkLookupKey(item.id), item);
  }

  const etatByKey = new Map<string, RefTableItem>();
  const etatIds = new Set<string>();
  for (const item of refTables.etats || []) {
    etatIds.add(item.id);
    etatByKey.set(normalizeFkLookupKey(item.nom), item);
    etatByKey.set(normalizeFkLookupKey(item.id), item);
  }

  const persByKey = new Map<string, Personne>();
  let nextPersId = personnes.reduce((mx, p) => Math.max(mx, Number(p.id_personne) || 0), 0) + 1;
  for (const p of personnes) {
    const fullA = normalizeFkLookupKey(`${p.prenom || ''} ${p.nom || ''}`);
    const fullB = normalizeFkLookupKey(`${p.nom || ''} ${p.prenom || ''}`);
    if (fullA) persByKey.set(fullA, p);
    if (fullB) persByKey.set(fullB, p);
    persByKey.set(String(p.id_personne), p);
  }

  const resolveOrCreateRef = (
    table: 'priorites' | 'statuts' | 'categories' | 'etats',
    rawLabel: string
  ): { item: RefTableItem; newlyCreated: boolean } | null => {
    const clean = String(rawLabel || '').replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    const key = normalizeFkLookupKey(clean);
    const map =
      table === 'priorites'
        ? prioByKey
        : table === 'statuts'
          ? statByKey
          : table === 'etats'
            ? etatByKey
            : catByKey;
    const idSet =
      table === 'priorites'
        ? prioIds
        : table === 'statuts'
          ? statIds
          : table === 'etats'
            ? etatIds
            : catIds;
    const existing = map.get(key);
    if (existing) {
      return { item: existing, newlyCreated: false };
    }

    const prefix =
      table === 'priorites' ? 'prio' : table === 'statuts' ? 'stat' : table === 'etats' ? 'etat' : 'cat';
    const newId = sanitizeRefItemId(prefix, clean, idSet);
    if (table === 'etats' && !Array.isArray(refTables.etats)) {
      refTables.etats = [];
    }
    const list = (table === 'etats' ? refTables.etats : refTables[table]) as RefTableItem[];
    const color = AUTO_REF_PALETTE[(list.length + createdForeignKeys.length) % AUTO_REF_PALETTE.length];
    const normStat = normalizeFkLookupKey(clean);
    const newItem: RefTableItem = {
      id: newId,
      nom: clean,
      couleur: color,
      ordre: list.length + 1,
      ...(table === 'etats' ? { customOrder: true } : {}),
      ...(table === 'statuts'
        ? {
            systemCode: /^(fait|termine|terminee|done|clos|valide|oui|1|x)$/.test(normStat)
              ? 'termine'
              : 'active',
          }
        : {}),
    };
    list.push(newItem);
    map.set(key, newItem);
    map.set(normalizeFkLookupKey(newId), newItem);
    createdForeignKeys.push({ table, label: clean, id: newId });
    return { item: newItem, newlyCreated: true };
  };

  const resolveOrCreatePersonne = (
    rawName: string,
    defaultRole: 'Responsable' | 'Demandeur' | 'Exécutant' | 'Fournisseur' | 'Sous-traitant' = 'Responsable'
  ): { personne: Personne; newlyCreated: boolean } | null => {
    const clean = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    const key = normalizeFkLookupKey(clean);
    const existing = persByKey.get(key);
    if (existing) {
      return { personne: existing, newlyCreated: false };
    }
    const parts = clean.split(' ');
    const prenom = parts.length > 1 ? parts[0] : clean;
    const nom = parts.length > 1 ? parts.slice(1).join(' ') : '';
    const created: Personne = {
      id_personne: nextPersId++,
      uid: generatePermanentItemUid('pe'),
      type_acteur: 2,
      prenom,
      nom,
      entreprise: '',
      fonction: '',
      role: defaultRole,
      departement: '',
      email: '',
      tel_gsm: '',
    };
    personnes.push(created);
    persByKey.set(key, created);
    if (nom) {
      persByKey.set(normalizeFkLookupKey(`${nom} ${prenom}`), created);
    }
    persByKey.set(String(created.id_personne), created);
    createdForeignKeys.push({ table: 'personnes', label: clean, id: String(created.id_personne) });
    return { personne: created, newlyCreated: true };
  };

  // Inverser `columnToFieldMap` : champ interne -> liste de colonnes sources
  const fieldToColumns = new Map<SpreadsheetTargetFieldKey, string[]>();
  for (const [col, target] of Object.entries(options.columnToFieldMap || {})) {
    if (!target || target === SPREADSHEET_IGNORE_COLUMN_VALUE) continue;
    const arr = fieldToColumns.get(target) || [];
    arr.push(col);
    fieldToColumns.set(target, arr);
  }

  // En mode `auto_dmy`, analyser toute la colonne de dates pour détecter automatiquement `MM/JJ/AAAA` (second segment > 12)
  const mappedDateCol = fieldToColumns.get('date_prevue')?.[0] || null;
  const colDateHint =
    datePref === 'auto_dmy' && mappedDateCol
      ? detectDateOrderHintFromSample(options.rows, mappedDateCol)
      : null;
  const effectiveDatePref: SpreadsheetDateOrderPreference =
    datePref === 'auto_dmy' && colDateHint?.resolvedUnambiguouslyByColumn
      ? colDateHint.suggestedPreference
      : datePref;
  const shouldFlagAmbiguousDates =
    datePref === 'auto_dmy' && !colDateHint?.resolvedUnambiguouslyByColumn;

  const readMappedCellValue = (
    field: SpreadsheetTargetFieldKey,
    rawRow: Record<string, unknown>,
    rowIdx: number
  ): { value: string; fromRule: boolean } => {
    const cols = fieldToColumns.get(field);
    if (cols && cols.length > 0) {
      const joined = cols
        .map((c) => {
          const v = rawRow[c];
          if (v === null || v === undefined) return '';
          if (v instanceof Date && !isNaN(v.getTime())) return formatDateISO(v);
          return String(v).replace(/\r\n/g, '\n').trim();
        })
        .filter((s) => s.length > 0)
        .join(field === 'categories' || field === 'liens' ? ', ' : ' — ');
      if (joined.length > 0) {
        return { value: joined, fromRule: false };
      }
    }
    const fallback = evaluateMissingFieldRule(options.missingFieldRules?.[field], rowIdx, rawRow, todayIso);
    return { value: fallback.value, fromRule: fallback.applied };
  };

  const existingElements = options.existingElements || [];
  let nextId = existingElements.reduce((mx, e) => Math.max(mx, Number(e.id_element) || 0), 0) + 1;
  const parentTitleLookup = new Map<string, number>();
  for (const el of existingElements) {
    if (el.id_element > 0 && el.titre_element) {
      parentTitleLookup.set(normalizeFkLookupKey(el.titre_element), el.id_element);
    }
  }

  const defaultPrioItem =
    refTables.priorites.find((p) => p.systemCode === 'normale') || refTables.priorites[0];
  const defaultStatItem =
    refTables.statuts.find((s) => s.systemCode === 'active' || s.systemCode === 'nouveau') ||
    refTables.statuts[0];

  const elements: AgendaElement[] = [];
  const pendingParentLabels: Array<{ element: AgendaElement; parentLabel: string }> = [];
  const unrecognizedSet = new Set<string>();
  const previewRows: SpreadsheetPreviewRow[] = [];
  let dateFormatErrorsCount = 0;
  let ambiguousDatesCount = 0;

  for (let rowIdx = 0; rowIdx < options.rows.length; rowIdx++) {
    const rawRow = options.rows[rowIdx] || {};
    // Filtrer toute ligne entièrement vide
    const hasAnyNonEmptyCell = Object.values(rawRow).some(
      (v) => v !== null && v !== undefined && String(v).trim().length > 0
    );
    if (!hasAnyNonEmptyCell) continue;

    const badges: SpreadsheetPreviewBadge[] = [];

    const titleRes = readMappedCellValue('titre_element', rawRow, rowIdx);
    const titre = titleRes.value || `Élément importé ${elements.length + 1}`;
    if (titleRes.fromRule) {
      badges.push({ kind: 'computed', label: 'Titre calculé' });
    }

    // Date prévue
    const dateCellRes = readMappedCellValue('date_prevue', rawRow, rowIdx);
    let datePrevue = '';
    if (dateCellRes.value) {
      const parsedDate = parseFlexibleSpreadsheetDate(dateCellRes.value, effectiveDatePref);
      if (!parsedDate.valid) {
        dateFormatErrorsCount++;
        badges.push({ kind: 'date_error', label: `Date invalide « ${dateCellRes.value} »` });
      } else {
        datePrevue = parsedDate.isoDate;
        if (parsedDate.ambiguous && shouldFlagAmbiguousDates) {
          ambiguousDatesCount++;
          badges.push({ kind: 'date_ambiguous', label: `Date ambiguë (${datePrevue})` });
        } else if (dateCellRes.fromRule) {
          badges.push({ kind: 'computed', label: 'Date auto' });
        }
      }
    }

    // Priorité (clé étrangère)
    const prioCell = readMappedCellValue('priorite', rawRow, rowIdx);
    let prioItem = defaultPrioItem;
    if (prioCell.value) {
      const resolvedPrio = resolveOrCreateRef('priorites', prioCell.value);
      if (resolvedPrio) {
        prioItem = resolvedPrio.item;
        if (resolvedPrio.newlyCreated) {
          badges.push({ kind: 'fk_create', label: `+Priorité « ${prioItem.nom} »` });
        }
      }
    }

    // Statut (clé étrangère)
    const statCell = readMappedCellValue('statut', rawRow, rowIdx);
    let statItem = defaultStatItem;
    if (statCell.value) {
      const resolvedStat = resolveOrCreateRef('statuts', statCell.value);
      if (resolvedStat) {
        statItem = resolvedStat.item;
        if (resolvedStat.newlyCreated) {
          badges.push({ kind: 'fk_create', label: `+Statut « ${statItem.nom} »` });
        }
      }
    }

    // État personnalisé (clé étrangère conditionnelle si module actif)
    let etatItem: RefTableItem | null = null;
    if (etatsActive) {
      const etatCell = readMappedCellValue('etat', rawRow, rowIdx);
      if (etatCell.value) {
        const resolvedEtat = resolveOrCreateRef('etats', etatCell.value);
        if (resolvedEtat) {
          etatItem = resolvedEtat.item;
          if (resolvedEtat.newlyCreated) {
            badges.push({ kind: 'fk_create', label: `+État « ${etatItem.nom} »` });
          }
        }
      }
    }

    // Catégories (clés étrangères multiples séparées par `,`, `;` ou `|`)
    const catCell = readMappedCellValue('categories', rawRow, rowIdx);
    const catItems: RefTableItem[] = [];
    if (catCell.value) {
      const parts = catCell.value
        .split(/[,;|]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const seenCatIds = new Set<string>();
      for (const part of parts) {
        const resolvedCat = resolveOrCreateRef('categories', part);
        if (resolvedCat && !seenCatIds.has(resolvedCat.item.id)) {
          seenCatIds.add(resolvedCat.item.id);
          catItems.push(resolvedCat.item);
          if (resolvedCat.newlyCreated) {
            badges.push({ kind: 'fk_create', label: `+Catégorie « ${resolvedCat.item.nom} »` });
          }
        }
      }
    }

    // Acteurs / Personnes
    const resolveActorField = (
      field: 'personne_assigne' | 'personne_referent' | 'personne_executant' | 'personne_fournisseur' | 'personne_sous_traitant',
      roleLabel: 'Responsable' | 'Demandeur' | 'Exécutant' | 'Fournisseur' | 'Sous-traitant',
      badgePrefix: string
    ): number | null => {
      const cell = readMappedCellValue(field, rawRow, rowIdx);
      if (!cell.value) return null;
      const resPers = resolveOrCreatePersonne(cell.value, roleLabel);
      if (!resPers) return null;
      if (resPers.newlyCreated) {
        badges.push({
          kind: 'fk_create',
          label: `+${badgePrefix} « ${cell.value.replace(/\s+/g, ' ').trim()} »`,
        });
      }
      return resPers.personne.id_personne;
    };

    const assigneId = resolveActorField('personne_assigne', 'Responsable', 'Acteur');
    const referentId = resolveActorField('personne_referent', 'Demandeur', 'Demandeur');
    const executantId = resolveActorField('personne_executant', 'Exécutant', 'Exécutant');
    const fournisseurId = resolveActorField('personne_fournisseur', 'Fournisseur', 'Fournisseur');
    const sousTraitantId = resolveActorField('personne_sous_traitant', 'Sous-traitant', 'Sous-traitant');

    // Périodicité intelligente + surcharges utilisateur à la volée
    const perCell = readMappedCellValue('periodicite', rawRow, rowIdx);
    let parsedPer = parseSpreadsheetPeriodicityText(perCell.value);
    let periodicityUnrecognized = false;
    if (!parsedPer.recognized) {
      const overrideKey = normalizeFkLookupKey(perCell.value);
      const override = options.periodicityOverrides?.[overrideKey] || options.defaultFallbackPeriodicity;
      if (override) {
        if (override.mode === 'custom' && override.unit) {
          const f = Math.max(1, Math.trunc(override.frequency || 1));
          const iv = Math.max(1, Math.trunc(override.interval || 1));
          parsedPer = {
            recognized: true,
            isRecurring: true,
            unit: override.unit,
            frequency: f,
            interval: iv,
            normalizedLabel: formatExplicitSpreadsheetPeriodicity({
              isRecurring: true,
              unit: override.unit,
              frequency: f,
              interval: iv,
            }),
            rawInput: perCell.value,
          };
        } else {
          parsedPer = {
            recognized: true,
            isRecurring: false,
            unit: 'aucune',
            frequency: 1,
            interval: 1,
            normalizedLabel: 'Ponctuel (par défaut)',
            rawInput: perCell.value,
          };
        }
      } else {
        periodicityUnrecognized = true;
        unrecognizedSet.add(perCell.value);
        badges.push({
          kind: 'periodicity_unrecognized',
          label: `Périodicité non reconnue « ${perCell.value} »`,
        });
      }
    }

    // Autres champs scalaires (avec préservation des retours à la ligne internes)
    const dureeRaw = readMappedCellValue('duree_prevue', rawRow, rowIdx).value;
    const dureeNum = dureeRaw ? Math.max(0, Math.round(Number(dureeRaw.replace(',', '.')) || 0)) : 0;

    const dureeReelleRaw = readMappedCellValue('duree_reelle', rawRow, rowIdx).value;
    const dureeReelleNum = dureeReelleRaw
      ? Math.max(0, Math.round(Number(dureeReelleRaw.replace(',', '.')) || 0))
      : 0;

    const ordreRaw = readMappedCellValue('ordre', rawRow, rowIdx).value;
    const ordreNum =
      ordreRaw && Number.isFinite(Number(ordreRaw)) ? Math.trunc(Number(ordreRaw)) : elements.length + 1;

    const descVal = readMappedCellValue('desc', rawRow, rowIdx).value;
    const notesBase = readMappedCellValue('notes', rawRow, rowIdx).value;
    const liensRaw = readMappedCellValue('liens', rawRow, rowIdx).value;
    const liens = liensRaw
      ? liensRaw
          .split(/[\s,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const notesVal =
      liens.length > 0
        ? [notesBase, `Liens : ${liens.join(', ')}`].filter(Boolean).join('\n')
        : notesBase;

    const parentCellVal = readMappedCellValue('parent_label', rawRow, rowIdx).value;

    const elementId = nextId++;
    const catIdsList = catItems.map((c) => c.id);
    const element: AgendaElement = {
      id_element: elementId,
      uid: generatePermanentItemUid('el'),
      parentId: null,
      ordre: ordreNum,
      titre_element: titre,
      desc: descVal,
      date_prevue: datePrevue,
      duree_prevue: dureeNum,
      duree_reelle: dureeReelleNum,
      selection: false,
      priorite: (prioItem?.nom || 'Normale') as AgendaElement['priorite'],
      prioriteId: prioItem?.id || 'prio_normale',
      statut: (statItem?.nom || 'Active') as AgendaElement['statut'],
      statutId: statItem?.id || 'stat_active',
      ...(etatsActive && etatItem ? { etat: etatItem.nom, etatId: etatItem.id } : {}),
      categorieId: catIdsList[0] || null,
      ...(catIdsList.length > 0 ? { categoryIds: catIdsList } : {}),
      id_responsable: assigneId || personnes[0]?.id_personne || 1,
      id_demandeur: referentId,
      id_executant: executantId,
      id_fournisseur: fournisseurId,
      id_sous_traitant: sousTraitantId,
      id_element_parent: null,
      recursif: parsedPer.isRecurring,
      recurrence_unit: parsedPer.isRecurring ? parsedPer.unit : 'aucune',
      recurrence_frequency: parsedPer.isRecurring ? parsedPer.frequency : 1,
      recurrence_interval: parsedPer.isRecurring ? parsedPer.interval : 1,
      medias: [],
      notes: notesVal,
    };

    if (parsedPer.isRecurring) {
      Object.assign(element, normalizeElementRecurrenceConfig(element));
    } else {
      Object.assign(element, resetElementRecurrenceToNone(element));
    }

    elements.push(element);
    parentTitleLookup.set(normalizeFkLookupKey(titre), elementId);
    if (parentCellVal) {
      pendingParentLabels.push({ element, parentLabel: parentCellVal });
    }

    if (previewRows.length < previewLimit) {
      previewRows.push({
        rowNumber: rowIdx + 1,
        titre,
        datePrevue: datePrevue || '—',
        prioriteLabel: prioItem?.nom || 'Normale',
        statutLabel: statItem?.nom || 'Active',
        ...(etatsActive ? { etatLabel: etatItem?.nom || '—' } : {}),
        categoriesLabel: catItems.length > 0 ? catItems.map((c) => c.nom).join(', ') : '—',
        periodiciteLabel: periodicityUnrecognized ? `⚠ ${perCell.value} (→ Ponctuel)` : parsedPer.normalizedLabel,
        rawPeriodicite: perCell.value,
        periodicityUnrecognized,
        badges,
      });
    }
  }

  // Résoudre les parents par ID ou par libellé sur l'ensemble du lot et de l'agenda existant (sans cycle)
  for (const pending of pendingParentLabels) {
    const rawParent = pending.parentLabel.trim();
    if (!rawParent) continue;
    let resolvedParentId: number | null = null;
    if (/^\d+$/.test(rawParent)) {
      const candidateId = Number(rawParent);
      if (candidateId > 0 && candidateId !== pending.element.id_element) {
        resolvedParentId = candidateId;
      }
    }
    if (resolvedParentId === null) {
      const byTitle = parentTitleLookup.get(normalizeFkLookupKey(rawParent));
      if (byTitle && byTitle !== pending.element.id_element) {
        resolvedParentId = byTitle;
      }
    }
    if (resolvedParentId !== null) {
      pending.element.parentId = resolvedParentId;
    }
  }

  return {
    elements,
    refTables,
    personnes,
    createdForeignKeys,
    unrecognizedPeriodicities: Array.from(unrecognizedSet),
    dateFormatErrorsCount,
    ambiguousDatesCount,
    previewRows,
  };
}

/* ============================================================================
   C, D, E. Export Tableur lisible (IDs -> Libellés, Périodicité explicite, UTF-8 BOM)
   ============================================================================ */

export interface BuildReadableSpreadsheetExportOptions {
  elements: readonly AgendaElement[];
  refTables: AgendaReferenceTables;
  personnes: readonly Personne[];
  selectedFields?: readonly SpreadsheetTargetFieldKey[];
  parametres?: Partial<Parametres> | null;
  enabledModules?: readonly string[] | null;
}

export function buildReadableSpreadsheetExportTable(options: BuildReadableSpreadsheetExportOptions): {
  headers: string[];
  fieldKeys: SpreadsheetTargetFieldKey[];
  rows: Record<string, string | number>[];
} {
  const hasExplicitModuleCtx =
    options.parametres !== undefined || options.enabledModules !== undefined;
  const etatsActive = hasExplicitModuleCtx
    ? isEtatsModuleEnabledInSpreadsheetCtx({
        parametres: options.parametres,
        enabledModules: options.enabledModules,
      })
    : Array.isArray(options.refTables?.etats);
  const availableDefs = getSpreadsheetTargetFieldsForModules({
    enabledModules: etatsActive ? ['etats_personnalises'] : [],
  });
  const activeDefs =
    options.selectedFields && options.selectedFields.length > 0
      ? availableDefs.filter((d) => options.selectedFields!.includes(d.key))
      : availableDefs;

  const prioById = new Map(options.refTables.priorites.map((p) => [p.id, p.nom]));
  const statById = new Map(options.refTables.statuts.map((s) => [s.id, s.nom]));
  const etatById = new Map((options.refTables.etats || []).map((e) => [e.id, e.nom]));
  const catById = new Map(options.refTables.categories.map((c) => [c.id, c.nom]));
  const persById = new Map(
    options.personnes.map((p) => [
      p.id_personne,
      `${p.prenom || ''} ${p.nom || ''}`.replace(/\s+/g, ' ').trim(),
    ])
  );
  const elemTitleById = new Map(
    options.elements
      .filter((e) => e.id_element > 0)
      .map((e) => [e.id_element, e.titre_element || `Élément #${e.id_element}`])
  );

  const headers = activeDefs.map((d) => d.defaultExportHeader);
  const fieldKeys = activeDefs.map((d) => d.key);
  const rows: Record<string, string | number>[] = [];

  for (const el of options.elements) {
    if (el.id_element < 0 || el.isTrash || el.isVirtualRecurrence) continue;
    const row: Record<string, string | number> = {};
    const spec = resolveEffectiveRecurrenceSpec(el);
    const catIds =
      el.categoryIds && el.categoryIds.length > 0
        ? el.categoryIds
        : el.categorieId
          ? [el.categorieId]
          : [];

    for (const def of activeDefs) {
      let val: string | number = '';
      switch (def.key) {
        case 'titre_element':
          val = el.titre_element || '';
          break;
        case 'date_prevue':
          val = el.date_prevue || '';
          break;
        case 'priorite':
          val = (el.prioriteId && prioById.get(el.prioriteId)) || el.priorite || 'Normale';
          break;
        case 'statut':
          val = (el.statutId && statById.get(el.statutId)) || el.statut || 'Active';
          break;
        case 'etat':
          val = etatsActive ? (el.etatId && etatById.get(el.etatId)) || el.etat || '' : '';
          break;
        case 'categories':
          val = catIds
            .map((cid) => catById.get(cid) || '')
            .filter(Boolean)
            .join(', ');
          break;
        case 'periodicite':
          val = formatExplicitSpreadsheetPeriodicity({
            isRecurring: spec.isRecurring,
            unit: spec.unit,
            frequency: spec.frequency,
            interval: spec.interval,
          });
          break;
        case 'duree_prevue':
          val = typeof el.duree_prevue === 'number' && el.duree_prevue > 0 ? el.duree_prevue : '';
          break;
        case 'duree_reelle':
          val = typeof el.duree_reelle === 'number' && el.duree_reelle > 0 ? el.duree_reelle : '';
          break;
        case 'parent_label':
          val = el.parentId ? elemTitleById.get(el.parentId) || '' : '';
          break;
        case 'personne_assigne':
          val = el.id_responsable ? persById.get(el.id_responsable) || '' : '';
          break;
        case 'personne_referent':
          val = el.id_demandeur ? persById.get(el.id_demandeur) || '' : '';
          break;
        case 'personne_executant':
          val = el.id_executant ? persById.get(el.id_executant) || '' : '';
          break;
        case 'personne_fournisseur':
          val = el.id_fournisseur ? persById.get(el.id_fournisseur) || '' : '';
          break;
        case 'personne_sous_traitant':
          val = el.id_sous_traitant ? persById.get(el.id_sous_traitant) || '' : '';
          break;
        case 'desc':
          val = el.desc || '';
          break;
        case 'notes':
          val = el.notes || '';
          break;
        case 'liens': {
          const urls = `${el.notes || ''} ${el.desc || ''}`.match(/https?:\/\/[^\s,;)]+/gi);
          val = urls ? Array.from(new Set(urls)).join(', ') : '';
          break;
        }
        case 'ordre':
          val = typeof el.ordre === 'number' ? el.ordre : '';
          break;
      }
      row[def.defaultExportHeader] = val;
    }
    rows.push(row);
  }

  return { headers, fieldKeys, rows };
}

/**
 * Sérialise un tableau d'export lisible en CSV conforme RFC 4180 avec préfixe systématique **UTF-8 BOM** (`\uFEFF`)
 * afin que Microsoft Excel et Google Sheets affichent immédiatement les caractères accentués et les sauts de ligne internes.
 */
export function serializeReadableSpreadsheetToCsvWithBom(
  options: BuildReadableSpreadsheetExportOptions,
  delimiter: ',' | ';' | '\t' = ';'
): string {
  const { headers, rows } = buildReadableSpreadsheetExportTable(options);
  const escapeCell = (raw: string | number): string => {
    const str = String(raw ?? '');
    if (str.includes('"') || str.includes(delimiter) || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];
  lines.push(headers.map((h) => escapeCell(h)).join(delimiter));
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCell(r[h] ?? '')).join(delimiter));
  }
  return UTF8_BOM + lines.join('\r\n') + '\r\n';
}
