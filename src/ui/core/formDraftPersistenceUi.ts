/**
 * @file src/ui/core/formDraftPersistenceUi.ts
 * @description Étape 2 (Proposition 1) — Sauvegarde continue en temps réel des brouillons
 * de formulaires ouverts (`#modal-element` / `#form-element` et `#modal-personnes` / `#form-personne`),
 * vidage synchrone sur `visibilitychange` / `pagehide` / `beforeunload`, et restauration automatique
 * transparente après rechargement inopiné ou fermeture accidentelle de l'onglet.
 */

import {
  DEFAULT_INITIAL_AGENDA_ID,
  normalizeMediaList,
  type MediaAttachment,
} from '../../logic.ts';

import {
  AppState,
  getUiCoreCallbacks,
  showToast,
} from './appStateStore.ts';

import {
  ensureRecurrenceBuilder,
  getRecurrenceBuilder,
  type RecurrenceBuilderDraftState,
} from './recurrenceBuilderUi.ts';

export interface ElementFormDraftPayload {
  editingElementId: number | null;
  date_prevue: string;
  prioriteId: string;
  titre_element: string;
  statutId: string;
  categoryIds: string[];
  parentId: string;
  desc: string;
  notes: string;
  id_responsable: string;
  id_demandeur: string;
  id_executant: string;
  id_fournisseur: string;
  id_sous_traitant: string;
  duree_prevue: string;
  duree_reelle: string;
  medias: MediaAttachment[];
  recurrenceDraft: RecurrenceBuilderDraftState | null;
}

export interface PersonFormDraftPayload {
  editingPersonId: number | null;
  prenom: string;
  nom: string;
  entreprise: string;
  role: string;
  medias: MediaAttachment[];
}

export interface FormDraftDomHelpers {
  getElementMedias?: () => MediaAttachment[];
  setElementMedias?: (medias: MediaAttachment[]) => void;
  getPersonMedias?: () => MediaAttachment[];
  setPersonMedias?: (medias: MediaAttachment[]) => void;
  getSelectedCategoryIds?: () => string[];
  setSelectedCategoryIds?: (ids: string[]) => void;
  setParentValue?: (rawParentId: string) => void;
  syncModalTextareas?: (root?: ParentNode | null) => void;
}

const domHelpers: FormDraftDomHelpers = {};

let isRestoringDraftInProgress = false;
let formDraftEventsBound = false;
let activeElementBaselineSig = '';
let activePersonBaselineSig = '';
let elementCaptureTimer: ReturnType<typeof setTimeout> | null = null;
let personCaptureTimer: ReturnType<typeof setTimeout> | null = null;

const DRAFT_CAPTURE_COALESCE_MS = 80;

export function registerFormDraftDomHelpers(partial: FormDraftDomHelpers): void {
  Object.assign(domHelpers, partial);
}

function getActiveAgendaIdSafe(): string {
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  return (
    AppState.activeAgendaId ||
    win?.OfflineDB?.getActiveAgendaId?.() ||
    DEFAULT_INITIAL_AGENDA_ID
  );
}

function isModalCurrentlyOpen(modalId: string): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById(modalId);
  return Boolean(el && el.classList.contains('is-open'));
}

function readInputValue(id: string): string {
  if (typeof document === 'undefined') return '';
  const el = document.getElementById(id) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement
    | null;
  return typeof el?.value === 'string' ? el.value : '';
}

function writeInputValue(id: string, val: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement
    | null;
  if (!el) return;
  if (el.tagName === 'SELECT') {
    const sel = el as HTMLSelectElement;
    if (!val || Array.from(sel.options).some((o) => o.value === val)) {
      sel.value = val;
    }
    return;
  }
  el.value = val;
}

export function captureCurrentElementFormPayload(): ElementFormDraftPayload {
  const rawId = readInputValue('element-form-id').trim();
  const parsedId = rawId ? Math.trunc(Number(rawId)) : 0;
  const recBuilder = getRecurrenceBuilder('element-recurrence-builder');
  const recState = recBuilder ? recBuilder.getState() : null;
  const medias = normalizeMediaList(domHelpers.getElementMedias?.() || []);
  const categoryIds = domHelpers.getSelectedCategoryIds
    ? [...domHelpers.getSelectedCategoryIds()]
    : readInputValue('element-form-categorie')
      ? [readInputValue('element-form-categorie')]
      : [];

  return {
    editingElementId: Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null,
    date_prevue: readInputValue('element-form-date'),
    prioriteId: readInputValue('element-form-priorite'),
    titre_element: readInputValue('element-form-titre'),
    statutId: readInputValue('element-form-statut'),
    categoryIds,
    parentId: readInputValue('element-form-parent'),
    desc: readInputValue('element-form-desc'),
    notes: readInputValue('element-form-notes'),
    id_responsable: readInputValue('element-form-responsable'),
    id_demandeur: readInputValue('element-form-demandeur'),
    id_executant: readInputValue('element-form-executant'),
    id_fournisseur: readInputValue('element-form-fournisseur'),
    id_sous_traitant: readInputValue('element-form-sous-traitant'),
    duree_prevue: readInputValue('element-form-duree-prevue'),
    duree_reelle: readInputValue('element-form-duree-reelle'),
    medias,
    recurrenceDraft: recState ? structuredClone(recState) : null,
  };
}

export function buildComparableElementDraftSignature(payload: ElementFormDraftPayload): string {
  const rec = payload.recurrenceDraft;
  return JSON.stringify({
    editingElementId: payload.editingElementId,
    date_prevue: payload.date_prevue,
    prioriteId: payload.prioriteId,
    titre_element: payload.titre_element,
    statutId: payload.statutId,
    categoryIds: [...(payload.categoryIds || [])].sort(),
    parentId: payload.parentId,
    desc: payload.desc,
    notes: payload.notes,
    id_responsable: payload.id_responsable === '__CREATE_NEW_PERSON__' ? '' : payload.id_responsable || '',
    id_demandeur: payload.id_demandeur === '__CREATE_NEW_PERSON__' ? '' : payload.id_demandeur || '',
    id_executant: payload.id_executant === '__CREATE_NEW_PERSON__' ? '' : payload.id_executant || '',
    id_fournisseur: payload.id_fournisseur === '__CREATE_NEW_PERSON__' ? '' : payload.id_fournisseur || '',
    id_sous_traitant: payload.id_sous_traitant === '__CREATE_NEW_PERSON__' ? '' : payload.id_sous_traitant || '',
    duree_prevue: String(Number(payload.duree_prevue) || 0),
    duree_reelle: String(Number(payload.duree_reelle) || 0),
    medias: (payload.medias || []).map((m) => `${m.kind}:${m.dataUrl}`),
    rec: rec
      ? {
          unit: rec.unit,
          frequency: rec.frequency,
          interval: rec.interval,
          daysOfWeek: rec.daysOfWeek,
          weeksOfMonth: rec.weeksOfMonth,
          weekDaysMap: rec.weekDaysMap,
          months: rec.months,
        }
      : null,
  });
}

export function captureCurrentPersonFormPayload(): PersonFormDraftPayload {
  const rawId = readInputValue('personne-form-id').trim();
  const parsedId = rawId ? Math.trunc(Number(rawId)) : 0;
  const medias = normalizeMediaList(domHelpers.getPersonMedias?.() || []);
  return {
    editingPersonId: Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null,
    prenom: readInputValue('personne-form-prenom'),
    nom: readInputValue('personne-form-nom'),
    entreprise: readInputValue('personne-form-entreprise'),
    role: readInputValue('personne-form-role') || 'Responsable',
    medias,
  };
}

export function buildComparablePersonDraftSignature(payload: PersonFormDraftPayload): string {
  return JSON.stringify({
    editingPersonId: payload.editingPersonId,
    prenom: payload.prenom,
    nom: payload.nom,
    entreprise: payload.entreprise,
    role: payload.role,
    medias: (payload.medias || []).map((m) => `${m.kind}:${m.dataUrl}`),
  });
}

function captureAndPersistElementDraftNow(): void {
  if (isRestoringDraftInProgress || !isModalCurrentlyOpen('modal-element')) return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.OfflineDB?.saveFormDraft) return;

  const agendaId = getActiveAgendaIdSafe();
  const payload = captureCurrentElementFormPayload();
  const currentSig = buildComparableElementDraftSignature(payload);

  if (!activeElementBaselineSig) {
    activeElementBaselineSig = currentSig;
    return;
  }

  if (currentSig === activeElementBaselineSig) {
    void win.OfflineDB.clearFormDraft?.(agendaId, 'element');
    return;
  }

  void win.OfflineDB.saveFormDraft(agendaId, 'element', payload, activeElementBaselineSig);
}

function captureAndPersistPersonDraftNow(): void {
  if (isRestoringDraftInProgress || !isModalCurrentlyOpen('modal-personnes')) return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (!win?.OfflineDB?.saveFormDraft) return;

  const agendaId = getActiveAgendaIdSafe();
  const payload = captureCurrentPersonFormPayload();
  const currentSig = buildComparablePersonDraftSignature(payload);

  if (!activePersonBaselineSig) {
    activePersonBaselineSig = currentSig;
    return;
  }

  const isBlankNewPerson =
    payload.editingPersonId === null &&
    !payload.prenom.trim() &&
    !payload.nom.trim() &&
    !payload.entreprise.trim() &&
    payload.medias.length === 0;

  if (currentSig === activePersonBaselineSig || isBlankNewPerson) {
    void win.OfflineDB.clearFormDraft?.(agendaId, 'personne');
    return;
  }

  void win.OfflineDB.saveFormDraft(agendaId, 'personne', payload, activePersonBaselineSig);
}

export function notifyElementModalOpenedForDraft(): void {
  if (isRestoringDraftInProgress) return;
  if (elementCaptureTimer) {
    clearTimeout(elementCaptureTimer);
    elementCaptureTimer = null;
  }
  activeElementBaselineSig = buildComparableElementDraftSignature(captureCurrentElementFormPayload());
}

export function notifyPersonModalOpenedForDraft(): void {
  if (isRestoringDraftInProgress) return;
  if (personCaptureTimer) {
    clearTimeout(personCaptureTimer);
    personCaptureTimer = null;
  }
  activePersonBaselineSig = buildComparablePersonDraftSignature(captureCurrentPersonFormPayload());
}

export function clearElementFormDraftOnCloseOrSubmit(): void {
  if (isRestoringDraftInProgress) return;
  if (elementCaptureTimer) {
    clearTimeout(elementCaptureTimer);
    elementCaptureTimer = null;
  }
  activeElementBaselineSig = '';
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  void win?.OfflineDB?.clearFormDraft?.(getActiveAgendaIdSafe(), 'element');
}

export function clearPersonFormDraftOnCloseOrSubmit(resetBaselineAfterClear = false): void {
  if (isRestoringDraftInProgress) return;
  if (personCaptureTimer) {
    clearTimeout(personCaptureTimer);
    personCaptureTimer = null;
  }
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  void win?.OfflineDB?.clearFormDraft?.(getActiveAgendaIdSafe(), 'personne');
  activePersonBaselineSig = resetBaselineAfterClear
    ? buildComparablePersonDraftSignature(captureCurrentPersonFormPayload())
    : '';
}

export function scheduleFormDraftCapture(kind: 'element' | 'personne'): void {
  if (isRestoringDraftInProgress) return;
  if (kind === 'element') {
    if (!isModalCurrentlyOpen('modal-element')) return;
    if (elementCaptureTimer) clearTimeout(elementCaptureTimer);
    elementCaptureTimer = setTimeout(() => {
      elementCaptureTimer = null;
      captureAndPersistElementDraftNow();
    }, DRAFT_CAPTURE_COALESCE_MS);
    return;
  }
  if (!isModalCurrentlyOpen('modal-personnes')) return;
  if (personCaptureTimer) clearTimeout(personCaptureTimer);
  personCaptureTimer = setTimeout(() => {
    personCaptureTimer = null;
    captureAndPersistPersonDraftNow();
  }, DRAFT_CAPTURE_COALESCE_MS);
}

/**
 * Vide immédiatement et de façon synchrone (`localStorage` + `IndexedDB`) tous les brouillons
 * de formulaires ouverts lors d'un masquage d'onglet (`visibilitychange`) ou d'une fermeture (`pagehide`).
 */
export function flushActiveFormDraftsNow(): void {
  if (elementCaptureTimer) {
    clearTimeout(elementCaptureTimer);
    elementCaptureTimer = null;
  }
  if (personCaptureTimer) {
    clearTimeout(personCaptureTimer);
    personCaptureTimer = null;
  }
  if (isModalCurrentlyOpen('modal-element')) {
    captureAndPersistElementDraftNow();
  }
  if (isModalCurrentlyOpen('modal-personnes')) {
    captureAndPersistPersonDraftNow();
  }
}

export function bindFormDraftAutosaveEvents(): void {
  if (typeof document === 'undefined' || formDraftEventsBound) return;
  formDraftEventsBound = true;

  const handleDomFieldMutation = (ev: Event): void => {
    if (isRestoringDraftInProgress) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    if (target.closest('#modal-element')) {
      scheduleFormDraftCapture('element');
    } else if (target.closest('#modal-personnes')) {
      scheduleFormDraftCapture('personne');
    }
  };

  document.addEventListener('input', handleDomFieldMutation, { passive: true });
  document.addEventListener('change', handleDomFieldMutation, { passive: true });
  document.addEventListener(
    'click',
    (ev) => {
      if (isRestoringDraftInProgress) return;
      const pathNodes = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
      const hitElementBuilderOrPicker = pathNodes.some(
        (n) =>
          n instanceof Element &&
          (n.id === 'element-recurrence-builder' ||
            n.id === 'element-form-categories-container' ||
            n.id === 'element-form-parent-picker')
      );
      if (hitElementBuilderOrPicker) {
        scheduleFormDraftCapture('element');
        return;
      }
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target) return;
      if (
        target.closest('#element-recurrence-builder') ||
        target.closest('#element-form-categories-container') ||
        target.closest('#element-form-parent-picker')
      ) {
        scheduleFormDraftCapture('element');
      }
    },
    { capture: true, passive: true }
  );
}

/**
 * Restaure automatiquement tout brouillon non validé après un rechargement imprévu ou un crash.
 */
export async function restorePendingFormDraftsAfterBoot(): Promise<{
  restoredElement: boolean;
  restoredPerson: boolean;
}> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { restoredElement: false, restoredPerson: false };
  }
  const win = window as any;
  if (!win.OfflineDB?.loadFormDraft) {
    return { restoredElement: false, restoredPerson: false };
  }

  const agendaId = getActiveAgendaIdSafe();
  const cb = getUiCoreCallbacks();
  let restoredElement = false;
  let restoredPerson = false;

  const elementEnv = await win.OfflineDB.loadFormDraft(agendaId, 'element').catch(() => null);
  if (elementEnv?.payload) {
    const p = elementEnv.payload as ElementFormDraftPayload;
    const savedSig = buildComparableElementDraftSignature(p);
    if (!elementEnv.baselineSignature || savedSig !== elementEnv.baselineSignature) {
      isRestoringDraftInProgress = true;
      try {
        const existingTarget =
          p.editingElementId &&
          (AppState.elements || []).some((e) => !e.isVirtualRecurrence && e.id_element === p.editingElementId)
            ? p.editingElementId
            : null;
        const parsedParentNum = p.parentId ? Math.trunc(Number(p.parentId)) : 0;
        const defaultParentNum =
          Number.isFinite(parsedParentNum) && parsedParentNum > 0 ? parsedParentNum : null;
        cb.openElementModal?.(existingTarget, p.date_prevue || null, defaultParentNum);

        writeInputValue('element-form-date', p.date_prevue || '');
        writeInputValue('element-form-priorite', p.prioriteId || '');
        writeInputValue('element-form-titre', p.titre_element || '');
        writeInputValue('element-form-statut', p.statutId || '');
        if (domHelpers.setSelectedCategoryIds && Array.isArray(p.categoryIds)) {
          domHelpers.setSelectedCategoryIds(p.categoryIds);
        }
        writeInputValue('element-form-categorie', p.categoryIds?.[0] || '');
        if (domHelpers.setParentValue) {
          domHelpers.setParentValue(p.parentId || '');
        } else {
          writeInputValue('element-form-parent', p.parentId || '');
        }
        writeInputValue('element-form-desc', p.desc || '');
        writeInputValue('element-form-notes', p.notes || '');
        if (p.id_responsable && p.id_responsable !== '__CREATE_NEW_PERSON__') {
          writeInputValue('element-form-responsable', p.id_responsable);
        }
        writeInputValue(
          'element-form-demandeur',
          p.id_demandeur === '__CREATE_NEW_PERSON__' ? '' : p.id_demandeur || ''
        );
        writeInputValue(
          'element-form-executant',
          p.id_executant === '__CREATE_NEW_PERSON__' ? '' : p.id_executant || ''
        );
        writeInputValue(
          'element-form-fournisseur',
          p.id_fournisseur === '__CREATE_NEW_PERSON__' ? '' : p.id_fournisseur || ''
        );
        writeInputValue(
          'element-form-sous-traitant',
          p.id_sous_traitant === '__CREATE_NEW_PERSON__' ? '' : p.id_sous_traitant || ''
        );
        writeInputValue('element-form-duree-prevue', p.duree_prevue || '0');
        writeInputValue('element-form-duree-reelle', p.duree_reelle || '0');
        if (domHelpers.setElementMedias && Array.isArray(p.medias)) {
          domHelpers.setElementMedias(p.medias);
        }
        if (p.recurrenceDraft) {
          ensureRecurrenceBuilder('element-recurrence-builder', {
            ...p.recurrenceDraft,
            referenceDateIso: p.date_prevue || p.recurrenceDraft.referenceDateIso,
            previewTitle: p.titre_element || p.recurrenceDraft.previewTitle || '',
          });
        }
        const modalEl = document.getElementById('modal-element');
        domHelpers.syncModalTextareas?.(modalEl);
        activeElementBaselineSig = elementEnv.baselineSignature || '';
        restoredElement = true;
      } finally {
        isRestoringDraftInProgress = false;
      }
      showToast("Brouillon d'élément non enregistré restauré automatiquement.", 'info');
    } else {
      void win.OfflineDB.clearFormDraft?.(agendaId, 'element');
    }
  }

  const personEnv = await win.OfflineDB.loadFormDraft(agendaId, 'personne').catch(() => null);
  if (personEnv?.payload) {
    const p = personEnv.payload as PersonFormDraftPayload;
    const savedSig = buildComparablePersonDraftSignature(p);
    if (!personEnv.baselineSignature || savedSig !== personEnv.baselineSignature) {
      isRestoringDraftInProgress = true;
      try {
        cb.renderPersonnesTable?.();
        cb.openModal?.('modal-personnes');
        const existingPerson =
          p.editingPersonId &&
          (AppState.personnes || []).some((per) => per.id_personne === p.editingPersonId)
            ? p.editingPersonId
            : null;
        writeInputValue('personne-form-id', existingPerson ? String(existingPerson) : '');
        writeInputValue('personne-form-prenom', p.prenom || '');
        writeInputValue('personne-form-nom', p.nom || '');
        writeInputValue('personne-form-entreprise', p.entreprise || '');
        writeInputValue('personne-form-role', p.role || 'Responsable');
        if (domHelpers.setPersonMedias && Array.isArray(p.medias)) {
          domHelpers.setPersonMedias(p.medias);
        }
        const printBtn = document.getElementById('btn-print-personne-fiche') as HTMLElement | null;
        if (printBtn) {
          printBtn.style.display = existingPerson ? 'inline-flex' : 'none';
        }
        activePersonBaselineSig = personEnv.baselineSignature || '';
        restoredPerson = true;
      } finally {
        isRestoringDraftInProgress = false;
      }
      showToast("Brouillon d'acteur non enregistré restauré automatiquement.", 'info');
    } else {
      void win.OfflineDB.clearFormDraft?.(agendaId, 'personne');
    }
  }

  return { restoredElement, restoredPerson };
}
