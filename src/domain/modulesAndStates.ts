/**
 * @file modulesAndStates.ts
 * @description Catalogue officiel des modules archétypaux par agenda, socle des 7 Statuts système verrouillés,
 *   5 modèles d'États libres (dont Vierge) et helpers purs de cycle de vie modulaire sans import UI/Stockage.
 */

import type { AgendaElement, AgendaReferenceTables, Parametres, RefTableItem } from './datesAndIdentity.ts';

export type ArchetypeModuleId = 'etats_personnalises' | (string & {});

export interface ArchetypeModuleCatalogEntry {
  id: ArchetypeModuleId;
  titre: string;
  description: string;
  refTableKeys: readonly (keyof AgendaReferenceTables)[];
  paramKeys: readonly (keyof Parametres)[];
  elementKeys: readonly (keyof AgendaElement)[];
  filterGroupKeys: readonly string[];
  simpleFilterPrefixes: readonly string[];
  sortCriterionFields: readonly string[];
  colorCriterionKeys: readonly string[];
}

export const ARCHETYPE_MODULES_CATALOG: readonly ArchetypeModuleCatalogEntry[] = [
  {
    id: 'etats_personnalises',
    titre: 'États personnalisés',
    description:
      'Ajoutez vos propres états libres (étapes de suivi ou états matériels : neuf, cassé, réparable, expédié...) avec modèles prêts à l’emploi ou modèle vierge.',
    refTableKeys: ['etats'],
    paramKeys: ['etats_template_id'],
    elementKeys: ['etat', 'etatId'],
    filterGroupKeys: ['etats', 'filter_etats'],
    simpleFilterPrefixes: ['etat:', 'etatId:'],
    sortCriterionFields: [],
    colorCriterionKeys: [],
  },
];

export function getArchetypeModuleCatalogEntry(moduleId: string): ArchetypeModuleCatalogEntry | undefined {
  const cleanId = String(moduleId || '').trim();
  return ARCHETYPE_MODULES_CATALOG.find((entry) => entry.id === cleanId);
}

export type SystemLockedStatusCode =
  | 'active'
  | 'nouveau'
  | 'en_attente'
  | 'blocage'
  | 'reporte'
  | 'termine'
  | 'supprime';

export interface SystemLockedStatusSpec {
  id: string;
  systemCode: SystemLockedStatusCode;
  nom: string;
  couleur: string;
  ordre: number;
}

export const SYSTEM_LOCKED_STATUS_SPECS: readonly SystemLockedStatusSpec[] = [
  { id: 'stat_active', systemCode: 'active', nom: 'Activé', couleur: '#3b82f6', ordre: 1 },
  { id: 'stat_nouveau', systemCode: 'nouveau', nom: 'Nouveau', couleur: '#eab308', ordre: 2 },
  { id: 'stat_en_attente', systemCode: 'en_attente', nom: 'En attente', couleur: '#f59e0b', ordre: 3 },
  { id: 'stat_blocage', systemCode: 'blocage', nom: 'Bloqué', couleur: '#ef4444', ordre: 4 },
  { id: 'stat_reporte', systemCode: 'reporte', nom: 'Reporté', couleur: '#8b5cf6', ordre: 5 },
  { id: 'stat_termine', systemCode: 'termine', nom: 'Terminé', couleur: '#10b981', ordre: 6 },
  { id: 'stat_supprime', systemCode: 'supprime', nom: 'Supprimé', couleur: '#6b7280', ordre: 7 },
];

export type EtatCycleTemplateId = 'vierge' | 'standard' | 'achats_ventes' | 'locations_prets' | 'etat_materiel';

export interface EtatCycleTemplate {
  id: EtatCycleTemplateId;
  nom: string;
  items: readonly RefTableItem[];
}

const ETAT_WCAG_AA_PALETTE: readonly string[] = [
  '#2563eb', '#b45309', '#15803d', '#7c3aed', '#0e7490', '#dc2626', '#475569', '#be185d',
];

function normalizeToken(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function slugifyEtatId(label: string, fallbackIndex: number): string {
  const slug = String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `etat_${slug || `item_${fallbackIndex}`}`;
}

function buildTemplateRefItems(entries: ReadonlyArray<{ nom: string; couleur: string }>): RefTableItem[] {
  return entries.map((entry, idx) => ({
    id: slugifyEtatId(entry.nom, idx + 1),
    nom: entry.nom,
    couleur: entry.couleur,
    ordre: idx + 1,
    customOrder: true,
  }));
}

export const ETAT_CYCLE_TEMPLATES: readonly EtatCycleTemplate[] = [
  { id: 'vierge', nom: 'Vierge (liste vide à enrichir)', items: [] },
  {
    id: 'standard',
    nom: 'Standard (Suivi simple)',
    items: buildTemplateRefItems([
      { nom: 'À vérifier', couleur: '#2563eb' },
      { nom: 'En attente de retour', couleur: '#b45309' },
      { nom: 'Validé', couleur: '#15803d' },
    ]),
  },
  {
    id: 'achats_ventes',
    nom: 'Achats & Ventes (Particuliers)',
    items: buildTemplateRefItems([
      { nom: 'Annonce', couleur: '#475569' },
      { nom: 'Contact', couleur: '#0e7490' },
      { nom: 'Paiement', couleur: '#7c3aed' },
      { nom: 'Expédié', couleur: '#2563eb' },
      { nom: 'Réceptionné', couleur: '#15803d' },
      { nom: 'Litige / Retour', couleur: '#dc2626' },
    ]),
  },
  {
    id: 'locations_prets',
    nom: 'Locations & Prêts simples',
    items: buildTemplateRefItems([
      { nom: 'Proposition', couleur: '#475569' },
      { nom: 'Réservé', couleur: '#7c3aed' },
      { nom: 'En cours', couleur: '#2563eb' },
      { nom: 'Restitué', couleur: '#15803d' },
      { nom: 'Abîmé / Perdu', couleur: '#dc2626' },
    ]),
  },
  {
    id: 'etat_materiel',
    nom: 'État matériel & Entretien',
    items: buildTemplateRefItems([
      { nom: 'Neuf', couleur: '#15803d' },
      { nom: 'Bon état', couleur: '#0e7490' },
      { nom: 'À réparer', couleur: '#b45309' },
      { nom: 'Cassé', couleur: '#dc2626' },
      { nom: 'Disparu', couleur: '#475569' },
    ]),
  },
];

const SYSTEM_STATUS_BY_ID = new Map<string, SystemLockedStatusSpec>(
  SYSTEM_LOCKED_STATUS_SPECS.map((spec) => [spec.id.toLowerCase(), spec])
);
const SYSTEM_STATUS_BY_TOKEN = new Map<string, SystemLockedStatusSpec>();
for (const spec of SYSTEM_LOCKED_STATUS_SPECS) {
  SYSTEM_STATUS_BY_TOKEN.set(normalizeToken(spec.systemCode), spec);
  SYSTEM_STATUS_BY_TOKEN.set(normalizeToken(spec.nom), spec);
}
const activeSpec = SYSTEM_STATUS_BY_TOKEN.get('active');
if (activeSpec) SYSTEM_STATUS_BY_TOKEN.set('active', activeSpec);
const blocageSpec = SYSTEM_STATUS_BY_TOKEN.get('blocage');
if (blocageSpec) {
  SYSTEM_STATUS_BY_TOKEN.set('blocage', blocageSpec);
  SYSTEM_STATUS_BY_TOKEN.set('bloque', blocageSpec);
}

function matchSystemStatusToken(raw: unknown): SystemLockedStatusSpec | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return SYSTEM_STATUS_BY_ID.get(trimmed.toLowerCase()) || SYSTEM_STATUS_BY_TOKEN.get(normalizeToken(trimmed)) || null;
}

export function getSystemLockedStatusSpec(
  itemOrCodeOrId: Partial<RefTableItem> | string | null | undefined
): SystemLockedStatusSpec | null {
  if (!itemOrCodeOrId) return null;
  if (typeof itemOrCodeOrId === 'string') return matchSystemStatusToken(itemOrCodeOrId);
  if (typeof itemOrCodeOrId === 'object') {
    return (
      matchSystemStatusToken(itemOrCodeOrId.systemCode) ||
      matchSystemStatusToken(itemOrCodeOrId.id) ||
      matchSystemStatusToken(itemOrCodeOrId.nom) ||
      null
    );
  }
  return null;
}

export function isSystemLockedStatusItem(item: Partial<RefTableItem> | string | null | undefined): boolean {
  return getSystemLockedStatusSpec(item) !== null;
}

const SAFE_MODULE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export function normalizeEnabledModuleIds(raw: unknown): ArchetypeModuleId[] {
  let candidates: unknown[] = [];
  if (Array.isArray(raw)) {
    candidates = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) candidates = parsed;
      } catch {
        candidates = trimmed.split(/[,;|]+/);
      }
    } else {
      candidates = trimmed.split(/[,;|]+/);
    }
  } else {
    return [];
  }
  const out: ArchetypeModuleId[] = [];
  const seen = new Set<string>();
  for (const item of candidates) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || !SAFE_MODULE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id as ArchetypeModuleId);
  }
  return out;
}

export function isArchetypeModuleEnabled(
  parametres: Partial<Parametres> | null | undefined,
  moduleId: ArchetypeModuleId | string
): boolean {
  if (!parametres || !Array.isArray(parametres.enabled_modules)) return false;
  return normalizeEnabledModuleIds(parametres.enabled_modules).includes(moduleId as ArchetypeModuleId);
}

function isValidHexColor(raw: unknown): raw is string {
  return typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw.trim());
}

export function extractCustomLegacyStatusItems(
  rawStatuts?: readonly Partial<RefTableItem>[] | null,
  elements?: readonly Partial<AgendaElement>[] | null
): RefTableItem[] {
  const result: RefTableItem[] = [];
  const seenNames = new Set<string>();
  const seenIds = new Set<string>();
  const systemIds = new Set<string>(SYSTEM_LOCKED_STATUS_SPECS.map((s) => s.id.toLowerCase()));

  const ensureUniqueId = (preferredId: string | undefined, label: string): string => {
    const cleaned = typeof preferredId === 'string' ? preferredId.trim() : '';
    const base = cleaned && !systemIds.has(cleaned.toLowerCase()) ? cleaned : slugifyEtatId(label, result.length + 1);
    let candidate = base;
    let suffix = 2;
    while (seenIds.has(candidate.toLowerCase()) || systemIds.has(candidate.toLowerCase())) {
      candidate = `${base}_${suffix++}`;
    }
    seenIds.add(candidate.toLowerCase());
    return candidate;
  };

  if (Array.isArray(rawStatuts)) {
    for (const raw of rawStatuts) {
      if (!raw || typeof raw !== 'object' || isSystemLockedStatusItem(raw)) continue;
      const nom = typeof raw.nom === 'string' ? raw.nom.trim() : '';
      const normName = normalizeToken(nom);
      if (!nom || !normName || seenNames.has(normName)) continue;
      seenNames.add(normName);
      const couleur = isValidHexColor(raw.couleur)
        ? raw.couleur.trim()
        : ETAT_WCAG_AA_PALETTE[result.length % ETAT_WCAG_AA_PALETTE.length];
      const id = ensureUniqueId(typeof raw.id === 'string' ? raw.id : undefined, nom);
      result.push({ id, nom, couleur, ordre: result.length + 1, customOrder: true });
    }
  }

  if (Array.isArray(elements)) {
    for (const el of elements) {
      if (!el || typeof el !== 'object') continue;
      const rawName = typeof el.statut === 'string' ? el.statut.trim() : '';
      const rawId = typeof el.statutId === 'string' ? el.statutId.trim() : '';
      if (!rawName || getSystemLockedStatusSpec(rawName)) continue;
      if (rawId && (getSystemLockedStatusSpec(rawId) || seenIds.has(rawId.toLowerCase()))) continue;
      const normName = normalizeToken(rawName);
      if (!normName || seenNames.has(normName)) continue;
      seenNames.add(normName);
      const id = ensureUniqueId(rawId || undefined, rawName);
      result.push({
        id,
        nom: rawName,
        couleur: ETAT_WCAG_AA_PALETTE[result.length % ETAT_WCAG_AA_PALETTE.length],
        ordre: result.length + 1,
        customOrder: true,
      });
    }
  }
  return result;
}

export function getEtatCycleTemplate(templateId: EtatCycleTemplateId | string): EtatCycleTemplate | null {
  const key = String(templateId ?? '').trim();
  return ETAT_CYCLE_TEMPLATES.find((tpl) => tpl.id === key) || null;
}

function cloneCleanEtatItem(item: Partial<RefTableItem>, ordre: number, fallbackIdSeed: number): RefTableItem | null {
  if (!item || typeof item !== 'object') return null;
  const nom = typeof item.nom === 'string' ? item.nom.trim() : '';
  if (!nom) return null;
  const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : slugifyEtatId(nom, fallbackIdSeed);
  const couleur = isValidHexColor(item.couleur)
    ? item.couleur.trim()
    : ETAT_WCAG_AA_PALETTE[(ordre - 1) % ETAT_WCAG_AA_PALETTE.length];
  return { id, nom, couleur, ordre, customOrder: true };
}

export function applyEtatTemplateToList(
  existingEtats: readonly RefTableItem[] | null | undefined,
  templateId: EtatCycleTemplateId | string,
  mode: 'replace' | 'merge' = 'replace'
): RefTableItem[] {
  const tpl = getEtatCycleTemplate(templateId);
  const templateItems = tpl
    ? tpl.items
        .map((it, idx) => cloneCleanEtatItem(it, idx + 1, idx + 1))
        .filter((it): it is RefTableItem => it !== null)
    : [];
  if (mode === 'replace') return templateItems;

  const merged: RefTableItem[] = [];
  const seenNames = new Set<string>();
  const seenIds = new Set<string>();
  const pushUnique = (item: RefTableItem) => {
    const normName = normalizeToken(item.nom);
    if (!normName || seenNames.has(normName)) return;
    let uniqueId = item.id;
    let suffix = 2;
    while (seenIds.has(uniqueId.toLowerCase())) uniqueId = `${item.id}_${suffix++}`;
    seenNames.add(normName);
    seenIds.add(uniqueId.toLowerCase());
    merged.push({ ...item, id: uniqueId, ordre: merged.length + 1, customOrder: true });
  };

  if (Array.isArray(existingEtats)) {
    for (const raw of existingEtats) {
      const cleaned = cloneCleanEtatItem(raw, merged.length + 1, merged.length + 1);
      if (cleaned) pushUnique(cleaned);
    }
  }
  for (const item of templateItems) pushUnique(item);
  return merged;
}

export interface PurgeModuleDataResult<
  TRef extends Partial<AgendaReferenceTables> = AgendaReferenceTables,
  TEl extends Partial<AgendaElement> = AgendaElement,
  TParams extends Partial<Parametres> = Parametres,
> {
  refTables: TRef;
  elements: TEl[];
  parametres: TParams;
}

export type PurgeEtatsModuleDataResult<
  TRef extends Partial<AgendaReferenceTables> = AgendaReferenceTables,
  TEl extends Partial<AgendaElement> = AgendaElement,
  TParams extends Partial<Parametres> = Parametres,
> = PurgeModuleDataResult<TRef, TEl, TParams>;

/**
 * Purge chirurgicalement toutes les données associées à un `moduleId` donné
 * (tables de référence, paramètres dédiés et champs portés par tous les éléments),
 * tout en conservant strictement intacts les autres modules actifs dans `enabled_modules`
 * et le garde-fou `enabled_modules: []` (Option B).
 */
export function purgeModuleData<
  TRef extends Partial<AgendaReferenceTables> = AgendaReferenceTables,
  TEl extends Partial<AgendaElement> = AgendaElement,
  TParams extends Partial<Parametres> = Parametres,
>(
  moduleId: ArchetypeModuleId,
  refTables: TRef,
  elements: readonly TEl[],
  parametres: TParams
): PurgeModuleDataResult<TRef, TEl, TParams> {
  const spec = getArchetypeModuleCatalogEntry(moduleId);
  const nextRefTables = { ...(refTables || ({} as TRef)) } as Record<string, unknown>;
  const nextParametres = { ...(parametres || ({} as TParams)) } as Record<string, unknown>;

  if (spec) {
    for (const refKey of spec.refTableKeys) {
      delete nextRefTables[String(refKey)];
    }
    for (const paramKey of spec.paramKeys) {
      delete nextParametres[String(paramKey)];
    }
  }

  const nextElements = Array.isArray(elements)
    ? elements.map((el) => {
        if (!el || typeof el !== 'object') return el;
        const copy = { ...(el as Record<string, unknown>) };
        if (spec) {
          for (const elKey of spec.elementKeys) {
            delete copy[String(elKey)];
          }
        }
        return copy as TEl;
      })
    : [];

  nextParametres.enabled_modules = normalizeEnabledModuleIds(nextParametres.enabled_modules).filter(
    (id) => id !== moduleId
  );

  return {
    refTables: nextRefTables as TRef,
    elements: nextElements,
    parametres: nextParametres as TParams,
  };
}

/**
 * Nettoie les éventuels résidus de tout module connu absent de `enabled_modules`
 * sans jamais toucher aux modules actifs ni aux modules inconnus préservés pour compatibilité ascendante.
 */
export function sanitizeInactiveModulesInData<
  TRef extends Partial<AgendaReferenceTables> = AgendaReferenceTables,
  TEl extends Partial<AgendaElement> = AgendaElement,
  TParams extends Partial<Parametres> = Parametres,
>(
  refTables: TRef,
  elements: readonly TEl[],
  parametres: TParams
): PurgeModuleDataResult<TRef, TEl, TParams> {
  let currentRefTables = refTables;
  let currentElements = [...(elements || [])];
  let currentParametres = parametres;
  const activeIds = new Set(normalizeEnabledModuleIds(parametres?.enabled_modules));

  for (const mod of ARCHETYPE_MODULES_CATALOG) {
    if (!activeIds.has(mod.id)) {
      const cleaned = purgeModuleData(mod.id, currentRefTables, currentElements, currentParametres);
      currentRefTables = cleaned.refTables;
      currentElements = cleaned.elements;
      currentParametres = cleaned.parametres;
    }
  }

  return {
    refTables: currentRefTables,
    elements: currentElements,
    parametres: currentParametres,
  };
}

export function purgeEtatsModuleData<
  TRef extends Partial<AgendaReferenceTables> = AgendaReferenceTables,
  TEl extends Partial<AgendaElement> = AgendaElement,
  TParams extends Partial<Parametres> = Parametres,
>(
  refTables: TRef,
  elements: readonly TEl[],
  parametres: TParams
): PurgeEtatsModuleDataResult<TRef, TEl, TParams> {
  return purgeModuleData('etats_personnalises', refTables, elements, parametres);
}

export interface ReconcileEtatsModuleMergeInput {
  localParametres?: Partial<Parametres> | null;
  remoteParametres?: Partial<Parametres> | null;
  baseParametres?: Partial<Parametres> | null;
  localHasEtats: boolean;
  remoteHasEtats: boolean;
  baseHasEtats: boolean;
  localDocUpdatedAt: string;
  remoteDocUpdatedAt: string;
}

export interface ReconcileEtatsModuleMergeResult {
  resolvedEnabledModules?: ArchetypeModuleId[];
  etatsActive: boolean;
  resolvedTemplateId?: EtatCycleTemplateId;
  shouldDeleteTemplateId: boolean;
  changedVsRemote: boolean;
}

function hasExplicitModulesArrayParam(p: Partial<Parametres> | null | undefined): boolean {
  const rawMods: unknown = p?.enabled_modules;
  return Boolean(Array.isArray(rawMods) || (typeof rawMods === 'string' && rawMods.trim().startsWith('[')));
}

function cleanTemplateIdParam(v: unknown): EtatCycleTemplateId | undefined {
  if (typeof v !== 'string') return undefined;
  const clean = v.trim();
  return clean ? (clean as EtatCycleTemplateId) : undefined;
}

export function reconcileEtatsModuleParamsForMerge(
  input: ReconcileEtatsModuleMergeInput
): ReconcileEtatsModuleMergeResult {
  const lHasArr = hasExplicitModulesArrayParam(input.localParametres);
  const rHasArr = hasExplicitModulesArrayParam(input.remoteParametres);
  const bHasArr = hasExplicitModulesArrayParam(input.baseParametres);

  const lModsOpt: ArchetypeModuleId[] | undefined = lHasArr
    ? normalizeEnabledModuleIds(input.localParametres?.enabled_modules)
    : input.localHasEtats
      ? ['etats_personnalises']
      : undefined;
  const rModsOpt: ArchetypeModuleId[] | undefined = rHasArr
    ? normalizeEnabledModuleIds(input.remoteParametres?.enabled_modules)
    : input.remoteHasEtats
      ? ['etats_personnalises']
      : undefined;
  const bModsOpt: ArchetypeModuleId[] | undefined = bHasArr
    ? normalizeEnabledModuleIds(input.baseParametres?.enabled_modules)
    : input.baseHasEtats
      ? ['etats_personnalises']
      : undefined;

  if (lModsOpt === undefined && rModsOpt === undefined) {
    return { etatsActive: false, shouldDeleteTemplateId: true, changedVsRemote: false };
  }

  const lMods = lModsOpt ?? [];
  const rMods = rModsOpt ?? [];
  const bMods = bModsOpt ?? [];
  const lJson = JSON.stringify(lMods);
  const rJson = JSON.stringify(rMods);
  const remoteIsNewer = Boolean(
    input.remoteDocUpdatedAt && input.localDocUpdatedAt && input.remoteDocUpdatedAt > input.localDocUpdatedAt
  );

  let resolvedEnabledModules: ArchetypeModuleId[];
  let changedVsRemote = false;

  if (lJson === rJson) {
    resolvedEnabledModules = [...rMods];
  } else if (input.baseParametres || bModsOpt !== undefined) {
    const bJson = JSON.stringify(bMods);
    const lChanged = lJson !== bJson;
    const rChanged = rJson !== bJson;
    if ((lChanged && !rChanged) || (!( !lChanged && rChanged) && !remoteIsNewer)) {
      resolvedEnabledModules = [...lMods];
      changedVsRemote = true;
    } else {
      resolvedEnabledModules = [...rMods];
    }
  } else if (rModsOpt === undefined || (lModsOpt !== undefined && !remoteIsNewer)) {
    resolvedEnabledModules = [...lMods];
    changedVsRemote = true;
  } else {
    resolvedEnabledModules = [...rMods];
  }

  const etatsActive = resolvedEnabledModules.includes('etats_personnalises');
  const localTpl = cleanTemplateIdParam(input.localParametres?.etats_template_id);
  const remoteTpl = cleanTemplateIdParam(input.remoteParametres?.etats_template_id);
  const baseTpl = cleanTemplateIdParam(input.baseParametres?.etats_template_id);

  if (!etatsActive) {
    return {
      resolvedEnabledModules,
      etatsActive: false,
      shouldDeleteTemplateId: true,
      changedVsRemote: changedVsRemote || remoteTpl !== undefined,
    };
  }

  let resolvedTemplateId: EtatCycleTemplateId | undefined = remoteTpl;
  let shouldDeleteTemplateId = remoteTpl === undefined;
  if (localTpl !== undefined) {
    const adoptLocalTpl =
      remoteTpl === undefined ||
      (localTpl !== remoteTpl &&
        (input.baseParametres
          ? (localTpl !== baseTpl && remoteTpl === baseTpl) ||
            (!(localTpl === baseTpl && remoteTpl !== baseTpl) && !remoteIsNewer)
          : !remoteIsNewer));
    if (adoptLocalTpl) {
      resolvedTemplateId = localTpl;
      shouldDeleteTemplateId = false;
      if (remoteTpl !== localTpl) changedVsRemote = true;
    }
  } else if (input.baseParametres && baseTpl !== undefined && remoteTpl === baseTpl) {
    resolvedTemplateId = undefined;
    shouldDeleteTemplateId = true;
    changedVsRemote = true;
  }

  return {
    resolvedEnabledModules,
    etatsActive: true,
    ...(resolvedTemplateId !== undefined ? { resolvedTemplateId } : {}),
    shouldDeleteTemplateId,
    changedVsRemote,
  };
}

