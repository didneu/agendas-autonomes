/**
 * @file src/ui/modals/etatsManagerModal.ts
 * @description Modale dédiée `#modal-etats` pour la gestion libre et plate des États personnalisés
 * de l'agenda actif : changement de modèle avec double confirmation visuelle, pastilles WCAG AA,
 * édition couleur/libellé, glisser-déposer sans poignée visible + boutons accessibles, et suppression libre.
 */

import {
  ETAT_CYCLE_TEMPLATES, countElementsUsingRefItem, deleteReferenceTableItemWithReassignment,
  getEtatCycleTemplate, normalizeHexColor, reorderRefTableItems, updateReferenceTableItemAndSyncElements,
  type EtatCycleTemplateId, type RefTableItem,
} from '../../logic.ts';
import {
  AppState, TRASH_ICON_SVG_HTML, activateEtatsModuleLocal, applyEtatTemplateToActiveAgendaLocal,
  escapeHtml, getUiCoreCallbacks, isEtatsModuleEnabledLocal, registerUiCoreCallbacks, showToast, syncRefTablesAndElements,
} from '../core/appStateStore.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';
import { saveStateToStorage } from '../core/persistenceAndSyncUi.ts';
import { computeCssColorRelativeLuminance, isDarkThemeActive } from '../core/themeAndTypographyUi.ts';
import { renderActiveView, sortElements } from '../views/listAndDailyViews.ts';
import { closeModal, openModal, registerModalCloseHook } from './modalManager.ts';

const ETAT_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: '#2563eb', label: 'Bleu roi' }, { hex: '#0e7490', label: 'Cyan soutenu' }, { hex: '#15803d', label: 'Vert forêt' },
  { hex: '#059669', label: 'Émeraude' }, { hex: '#b45309', label: 'Ambre foncé' }, { hex: '#dc2626', label: 'Rouge vif' },
  { hex: '#7c3aed', label: 'Violet' }, { hex: '#be185d', label: 'Framboise' }, { hex: '#4f46e5', label: 'Indigo' },
  { hex: '#475569', label: 'Ardoise' }, { hex: '#334155', label: 'Graphite' }, { hex: '#0f172a', label: 'Anthracite' },
];

const boundBodies = new WeakSet<HTMLElement>();
const boundBackBtns = new WeakSet<HTMLElement>();
let etatsManagerGlobalBound = false;
let returnToParametresMode = false;
let pendingEtatDeleteId: string | null = null;
let selectedTemplateId: EtatCycleTemplateId = 'standard';
let templateConfirmStep: 0 | 1 | 2 = 0;
let templateApplyMode: 'replace' | 'merge' = 'replace';
let draggedEtatId: string | null = null;
let lastPointerDownOnInput = false;

export function unmountEtatsManagerModal(): void {
  pendingEtatDeleteId = null;
  templateConfirmStep = 0;
  draggedEtatId = null;
  lastPointerDownOnInput = false;
  returnToParametresMode = false;
  if (typeof document === 'undefined') return;
  const bodyEl = document.getElementById('etats-manager-body');
  if (bodyEl) {
    bodyEl.innerHTML = '';
  }
  const modalEl = document.getElementById('modal-etats');
  if (modalEl) {
    modalEl.classList?.remove?.('is-open');
    modalEl.remove?.();
  }
}

export function mountEtatsManagerModalDom(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (!isEtatsModuleEnabledLocal()) {
    unmountEtatsManagerModal();
    return null;
  }
  let modalEl = document.getElementById('modal-etats');
  if (!modalEl && typeof document.createElement === 'function') {
    modalEl = document.createElement('div');
    modalEl.className = 'modal-backdrop';
    modalEl.id = 'modal-etats';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.setAttribute('aria-labelledby', 'modal-etats-title');
    modalEl.dataset.allowBackdropClose = '1';
    modalEl.innerHTML = `
      <div class="modal-card" style="max-width: 780px;">
        <div class="modal-header">
          <h3 class="modal-title" id="modal-etats-title">🏷️ États personnalisés de l'agenda</h3>
          <button type="button" class="modal-close-btn" data-close-modal="modal-etats" title="Fermer" aria-label="Fermer">${clayIconSvg('44B')}</button>
        </div>
        <div class="modal-body" id="etats-manager-body"></div>
        <div class="modal-footer" style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="btn btn-secondary" id="btn-etats-back-parametres" hidden>◂ Retour aux Paramètres</button>
          <button type="button" class="btn btn-primary" data-close-modal="modal-etats" style="margin-left: auto;">Fermer</button>
        </div>
      </div>
    `;
    const toastContainer = document.getElementById('toast-container');
    if (toastContainer?.parentElement && typeof toastContainer.parentElement.insertBefore === 'function') {
      toastContainer.parentElement.insertBefore(modalEl, toastContainer);
    } else {
      document.body?.appendChild?.(modalEl);
    }
  }
  const backBtn = modalEl?.querySelector?.<HTMLElement>('#btn-etats-back-parametres') || document.getElementById('btn-etats-back-parametres');
  if (backBtn && !boundBackBtns.has(backBtn)) {
    boundBackBtns.add(backBtn);
    backBtn.addEventListener('click', () => {
      returnToParametresMode = false;
      closeModal('modal-etats');
      openModal('modal-parametres');
    });
  }
  return modalEl;
}

const getContrastTextHex = (bgHex: string): string => {
  const lum = computeCssColorRelativeLuminance(bgHex);
  return lum !== null && lum > 0.28 ? '#0f172a' : '#ffffff';
};

function parseFlexibleHex(raw: string): string | null {
  const cleaned = (raw || '').trim().replace(/^#+/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) return `#${cleaned.split('').map((c) => c + c).join('').toLowerCase()}`;
  return null;
}

const syncReturnToParametresButton = (): void => {
  const backBtn = document.getElementById('btn-etats-back-parametres');
  if (backBtn) backBtn.toggleAttribute('hidden', !returnToParametresMode);
};

function closeEtatPalettes(root: HTMLElement | null, exceptKey?: string): void {
  root?.querySelectorAll<HTMLElement>('.ref-color-picker-group').forEach((g) => {
    if (exceptKey && g.dataset.etatColorGroup === exceptKey) return;
    g.classList.remove('is-palette-open');
    g.querySelector('[data-etat-palette-toggle]')?.setAttribute('aria-expanded', 'false');
    const p = g.querySelector<HTMLElement>('[data-etat-palette-popover]');
    if (p) p.hidden = true;
  });
}

function refreshAfterEtatsMutation(): void {
  syncRefTablesAndElements();
  const cb = getUiCoreCallbacks();
  cb.syncModuleVisibilityInDom?.();
  cb.refreshDynamicRefControls?.();
  cb.refreshMultiCriteriaFilterUI?.();
  renderActiveView();
  void saveStateToStorage({ markDirty: true });
}

function renderColorPickerHtml(key: string, rawHex: string | undefined, labelName: string, isNew: boolean): string {
  const safeHex = normalizeHexColor(rawHex, '#2563eb');
  const swatches = ETAT_SWATCHES.map((sw) => {
    const sel = sw.hex.toLowerCase() === safeHex.toLowerCase() ? 'is-selected' : '';
    return `<button type="button" class="ref-color-swatch-btn ${sel}" data-etat-swatch-target="${escapeHtml(key)}" data-swatch-hex="${escapeHtml(sw.hex)}" style="background-color: ${escapeHtml(sw.hex)};" title="${escapeHtml(sw.label)}" aria-label="${escapeHtml(sw.label)}"></button>`;
  }).join('');
  const cAttr = isNew ? 'id="etat-new-color" class="param-ref-color"' : `class="param-ref-color etat-edit-color" data-etat-id="${escapeHtml(key)}"`;
  const hAttr = isNew ? 'id="etat-new-color-hex" class="form-input param-ref-hex-input"' : `class="form-input param-ref-hex-input etat-edit-color-hex" data-etat-id="${escapeHtml(key)}"`;
  return `<div class="ref-color-picker-group" data-etat-color-group="${escapeHtml(key)}">
    <input type="color" ${cAttr} value="${escapeHtml(safeHex)}" title="Couleur (${escapeHtml(labelName)})" aria-label="Couleur de ${escapeHtml(labelName)}">
    <input type="text" ${hAttr} value="${escapeHtml(safeHex.toUpperCase())}" maxlength="7" spellcheck="false" autocomplete="off" placeholder="#RRGGBB" aria-label="Code hexadécimal de ${escapeHtml(labelName)}">
    <button type="button" class="btn btn-secondary btn-sm btn-ref-palette-toggle" data-etat-palette-toggle="${escapeHtml(key)}" aria-expanded="false" title="Nuancier WCAG AA" aria-label="Nuancier pour ${escapeHtml(labelName)}">${clayIconSvg('58B', { size: 18 })}</button>
    <div class="ref-color-palette-popover" data-etat-palette-popover="${escapeHtml(key)}" role="region" aria-label="Nuancier de ${escapeHtml(labelName)}" hidden>
      <div class="ref-color-palette-topbar"><span class="ref-color-palette-title">🎨 Nuancier WCAG AA</span><button type="button" class="popover-close-btn" data-close-etat-palette="1" title="Fermer" aria-label="Fermer">${clayIconSvg('44B', { size: 18 })}</button></div>
      <div class="ref-color-swatches-grid">${swatches}</div>
    </div>
  </div>`;
}

export function renderEtatsManagerModal(): void {
  if (typeof document === 'undefined') return;
  if (!isEtatsModuleEnabledLocal()) {
    unmountEtatsManagerModal();
    return;
  }
  mountEtatsManagerModalDom();
  syncReturnToParametresButton();
  const bodyEl = document.getElementById('etats-manager-body');
  if (!bodyEl) return;

  const agendaName = String(AppState.parametres?.liste_nom || '').trim() || 'Mon agenda';
  const list: RefTableItem[] = Array.isArray(AppState.refTables?.etats) ? AppState.refTables.etats : [];
  const isDark = isDarkThemeActive();
  const activeTplObj = AppState.parametres?.etats_template_id ? getEtatCycleTemplate(String(AppState.parametres.etats_template_id)) : null;
  const targetTplObj = getEtatCycleTemplate(selectedTemplateId) || ETAT_CYCLE_TEMPLATES[0];
  const tplOpts = ETAT_CYCLE_TEMPLATES.map((t) =>
    `<option value="${escapeHtml(t.id)}" ${t.id === selectedTemplateId ? 'selected' : ''}>${escapeHtml(t.nom)} (${t.items.length === 0 ? 'liste vide' : `${t.items.length} états`})</option>`
  ).join('');

  const s1Style = isDark ? 'background: rgba(245,158,11,0.14); border: 1.5px solid rgba(251,191,36,0.55); color: var(--color-text);' : 'background: #fffbeb; border: 1.5px solid #b45309; color: #451a03;';
  const s2Style = isDark ? 'background: rgba(239,68,68,0.14); border: 1.5px solid rgba(248,113,113,0.55); color: var(--color-text);' : 'background: #fef2f2; border: 1.5px solid #dc2626; color: #450a0a;';
  const usedElCount = (AppState.elements || []).filter((el) => el && !el.isVirtualRecurrence && (Boolean(el.etatId) || Boolean(el.etat))).length;

  let tplConfirmHtml = '';
  if (templateConfirmStep === 1) {
    tplConfirmHtml = `<div id="etats-template-confirm-box" style="margin-top: 10px; padding: 11px; border-radius: 10px; ${s1Style}">
      <div style="font-weight: 700; margin-bottom: 6px;">⚠️ Étape 1 / 2 — Mode d'application de « ${escapeHtml(targetTplObj.nom)} »</div>
      <div style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; margin-bottom: 10px;">
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;"><input type="radio" name="etats-tpl-mode" value="replace" ${templateApplyMode === 'replace' ? 'checked' : ''}><span><strong>Remplacement complet</strong> — Remplace les ${list.length} état(s) et nettoie les références sur ${usedElCount} élément(s).</span></label>
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;"><input type="radio" name="etats-tpl-mode" value="merge" ${templateApplyMode === 'merge' ? 'checked' : ''}><span><strong>Fusion additive</strong> — Conserve vos états et ajoute ceux manquants du modèle.</span></label>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-etats-tpl-cancel">Annuler</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-etats-tpl-step2">Continuer vers la confirmation finale</button>
      </div>
    </div>`;
  } else if (templateConfirmStep === 2) {
    const desc = templateApplyMode === 'replace'
      ? `Remplacer intégralement les ${list.length} état(s) actuel(s) par « ${escapeHtml(targetTplObj.nom)} » (${targetTplObj.items.length} état(s)) et nettoyer les états devenus absents.`
      : `Fusionner le modèle « ${escapeHtml(targetTplObj.nom)} » avec vos ${list.length} état(s) existant(s) sans en supprimer aucun.`;
    tplConfirmHtml = `<div id="etats-template-confirm-box" style="margin-top: 10px; padding: 11px; border-radius: 10px; ${s2Style}">
      <div style="font-weight: 700; margin-bottom: 6px;">🛑 Étape 2 / 2 — Confirmation finale du changement de modèle</div>
      <p style="margin: 0 0 10px 0; font-size: 13px; line-height: 1.45;">${desc}</p>
      <div style="display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-etats-tpl-cancel">Annuler</button>
        <button type="button" class="btn btn-danger btn-sm" id="btn-etats-tpl-confirm">Confirmer l'application</button>
      </div>
    </div>`;
  }

  const rowsHtml = list.length === 0
    ? `<div style="padding: 14px; text-align: center; font-size: 13px; color: var(--color-text-muted); border: 1px dashed var(--color-border); border-radius: 10px;">Aucun état personnalisé défini. Ajoutez-en un ci-dessous ou appliquez un modèle.</div>`
    : list.map((item, idx) => {
        const safeHex = normalizeHexColor(item.couleur, '#475569');
        const used = countElementsUsingRefItem(AppState.elements, 'etats', item.id, item.nom);
        const reassignOpts = [`<option value="">(Aucun état)</option>`, ...list.filter((o) => o.id !== item.id).map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.nom)}</option>`)].join('');
        const reassignBox = pendingEtatDeleteId === item.id
          ? `<div class="ref-reassign-box">
              <div style="font-weight: 600; margin-bottom: 4px;">⚠️ « ${escapeHtml(item.nom)} » est utilisé par <strong>${used} élément${used > 1 ? 's' : ''}</strong>. Choisissez le remplacement :</div>
              <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                <select class="form-select etat-reassign-select" data-etat-id="${escapeHtml(item.id)}" style="flex: 1; min-width: 170px;" aria-label="État de remplacement">${reassignOpts}</select>
                <button type="button" class="btn btn-danger btn-sm btn-confirm-etat-delete" data-etat-id="${escapeHtml(item.id)}">Confirmer &amp; Réattribuer</button>
                <button type="button" class="btn btn-secondary btn-sm btn-cancel-etat-delete">Annuler</button>
              </div>
            </div>` : '';
        return `<div class="param-ref-row-wrap" data-etat-id="${escapeHtml(item.id)}" draggable="true">
          <div class="param-ref-row">
            <span class="param-ref-drag-handle" data-etat-drag-handle="${escapeHtml(item.id)}" aria-hidden="true">⋮⋮</span>
            <span style="display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: ${escapeHtml(safeHex)}; color: ${getContrastTextHex(safeHex)}; white-space: nowrap; max-width: 120px; overflow: hidden; text-overflow: ellipsis;" title="Aperçu WCAG AA">${escapeHtml(item.nom)}</span>
            ${renderColorPickerHtml(item.id, safeHex, item.nom, false)}
            <input type="text" class="form-input param-ref-name-input etat-edit-name" data-etat-id="${escapeHtml(item.id)}" value="${escapeHtml(item.nom)}" maxlength="80" aria-label="Libellé de ${escapeHtml(item.nom)}">
            <span class="param-ref-usage" title="Éléments utilisant cet état">${used} élément${used > 1 ? 's' : ''}</span>
            <span class="param-ref-move-btns">
              <button type="button" class="btn btn-secondary btn-sm btn-move-ref-item btn-move-etat-up" data-etat-id="${escapeHtml(item.id)}" ${idx === 0 ? 'disabled' : ''} title="Monter « ${escapeHtml(item.nom)} »" aria-label="Monter ${escapeHtml(item.nom)}">${clayIconSvg('35B', { size: 16 })}</button>
              <button type="button" class="btn btn-secondary btn-sm btn-move-ref-item btn-move-etat-down" data-etat-id="${escapeHtml(item.id)}" ${idx === list.length - 1 ? 'disabled' : ''} title="Descendre « ${escapeHtml(item.nom)} »" aria-label="Descendre ${escapeHtml(item.nom)}">${clayIconSvg('36B', { size: 16 })}</button>
            </span>
            <button type="button" class="btn btn-secondary btn-sm btn-save-etat-item" data-etat-id="${escapeHtml(item.id)}" title="Enregistrer « ${escapeHtml(item.nom)} »" aria-label="Enregistrer ${escapeHtml(item.nom)}">${clayIconSvg('6B', { size: 18 })}</button>
            <button type="button" class="btn btn-secondary btn-sm btn-delete-etat-item btn-trash-icon" data-etat-id="${escapeHtml(item.id)}" title="Supprimer « ${escapeHtml(item.nom)} »" aria-label="Supprimer ${escapeHtml(item.nom)}">${TRASH_ICON_SVG_HTML}</button>
          </div>${reassignBox}
        </div>`;
      }).join('');

  bodyEl.innerHTML = `<div style="display: flex; flex-direction: column; gap: 14px;">
    <div style="padding: 10px 12px; border-radius: 10px; border: 1px solid var(--color-border); background: var(--color-bg-alt, var(--color-bg));">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;">
        <span style="font-size: 13px; color: var(--color-text);">Agenda : <strong>${escapeHtml(agendaName)}</strong>${activeTplObj ? ` · Modèle : <strong>${escapeHtml(activeTplObj.nom)}</strong>` : ''}</span>
        <span style="font-size: 12px; color: var(--color-text-muted);">${list.length} état${list.length > 1 ? 's' : ''} · 100 % libres</span>
      </div>
      <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
        <label class="form-label" for="etats-template-select" style="margin: 0; min-width: auto;">Modèle d'états :</label>
        <select id="etats-template-select" class="form-select" style="flex: 1; min-width: 210px;">${tplOpts}</select>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-etats-apply-template">Appliquer ce modèle</button>
      </div>${tplConfirmHtml}
    </div>
    <div class="param-ref-list" id="etats-manager-list">${rowsHtml}</div>
    <div class="param-ref-add-bar">
      ${renderColorPickerHtml('__new_etat__', '#2563eb', 'nouvel état', true)}
      <input type="text" id="etat-new-name" class="form-input param-ref-name-input" placeholder="Libellé du nouvel état (ex : À vérifier, Expédié, Cassé…)" maxlength="80" aria-label="Libellé du nouvel état">
      <button type="button" id="btn-etat-add" class="btn btn-primary btn-sm" title="Ajouter un nouvel état">${clayIconSvg('39B')} Ajouter</button>
    </div>
  </div>`;
  bindEtatsManagerModalEvents();
}

export function bindEtatsManagerModalEvents(): void {
  if (typeof document === 'undefined') return;
  if (!etatsManagerGlobalBound) {
    etatsManagerGlobalBound = true;
    registerModalCloseHook((id) => { if (id === 'modal-etats') { pendingEtatDeleteId = null; templateConfirmStep = 0; draggedEtatId = null; } });
    document.addEventListener('click', (ev) => {
      if (!(ev.target as HTMLElement | null)?.closest?.('.ref-color-picker-group')) closeEtatPalettes(document.getElementById('etats-manager-body'));
    });
  }
  const bodyEl = document.getElementById('etats-manager-body');
  if (!bodyEl) return;
  if (boundBodies.has(bodyEl)) return;
  boundBodies.add(bodyEl);

  const reorderEtats = (srcId: string, tgtId: string, pos: 'before' | 'after') => {
    if (!srcId || !tgtId || srcId === tgtId) return;
    AppState.refTables = { ...AppState.refTables, etats: reorderRefTableItems(AppState.refTables?.etats || [], srcId, tgtId, pos) };
    AppState.elements = sortElements(AppState.elements);
    refreshAfterEtatsMutation();
    renderEtatsManagerModal();
  };
  const clearDrag = () => bodyEl.querySelectorAll('.param-ref-row-wrap').forEach((el) => el.classList.remove('is-ref-dragging', 'ref-drag-over-before', 'ref-drag-over-after'));

  const syncColors = (key: string, hexLower: string) => {
    const grp = bodyEl.querySelector<HTMLElement>(`.ref-color-picker-group[data-etat-color-group="${CSS.escape(key)}"]`);
    if (!grp) return;
    const c = grp.querySelector<HTMLInputElement>('input[type="color"]');
    const h = grp.querySelector<HTMLInputElement>('.param-ref-hex-input');
    if (c) c.value = hexLower;
    if (h) h.value = hexLower.toUpperCase();
    grp.querySelectorAll<HTMLButtonElement>('.ref-color-swatch-btn').forEach((s) => s.classList.toggle('is-selected', (s.dataset.swatchHex || '').toLowerCase() === hexLower));
  };

  const upsertEtat = (etatId: string | null) => {
    const nInp = bodyEl.querySelector<HTMLInputElement>(etatId ? `.etat-edit-name[data-etat-id="${CSS.escape(etatId)}"]` : '#etat-new-name');
    const cInp = bodyEl.querySelector<HTMLInputElement>(etatId ? `.etat-edit-color[data-etat-id="${CSS.escape(etatId)}"]` : '#etat-new-color');
    const hInp = bodyEl.querySelector<HTMLInputElement>(etatId ? `.etat-edit-color-hex[data-etat-id="${CSS.escape(etatId)}"]` : '#etat-new-color-hex');
    const nom = nInp ? nInp.value.trim() : '';
    if (!nom) { showToast("Le libellé de l'état ne peut pas être vide.", 'warning'); nInp?.focus(); return; }
    if ((AppState.refTables?.etats || []).some((it) => it.id !== etatId && it.nom.toLowerCase() === nom.toLowerCase())) {
      showToast(`Un état nommé « ${nom} » existe déjà.`, 'warning');
      return;
    }
    const couleur = normalizeHexColor((hInp ? parseFlexibleHex(hInp.value) : null) || cInp?.value, '#2563eb');
    const res = updateReferenceTableItemAndSyncElements(AppState.refTables, AppState.elements, 'etats', etatId ? { id: etatId, nom, couleur } : { nom, couleur });
    if (!etatId) pendingEtatDeleteId = null;
    AppState.refTables = res.refTables;
    AppState.elements = sortElements(res.elements);
    refreshAfterEtatsMutation();
    renderEtatsManagerModal();
    showToast(etatId ? `État « ${res.item.nom} » enregistré.` : `État « ${res.item.nom} » ajouté.`, 'success');
  };

  const deleteEtat = (etatId: string, fallbackId: string | null) => {
    const res = deleteReferenceTableItemWithReassignment(AppState.refTables, AppState.elements, 'etats', etatId, fallbackId);
    if (!res.ok) return;
    pendingEtatDeleteId = null;
    AppState.refTables = res.refTables;
    AppState.elements = sortElements(res.elements);
    if (Array.isArray(AppState.multiCriteriaFilter?.etats)) {
      AppState.multiCriteriaFilter.etats = AppState.multiCriteriaFilter.etats.filter((id: string) => id !== etatId);
    }
    refreshAfterEtatsMutation();
    renderEtatsManagerModal();
    showToast(res.reassignedElementCount > 0 ? `État supprimé (${res.reassignedElementCount} élément(s) mis à jour).` : 'État supprimé.', 'info');
  };

  bodyEl.addEventListener('click', (ev) => {
    const tgt = ev.target as HTMLElement | null;
    if (!tgt) return;
    if (tgt.closest('#btn-etat-open-modules')) { closeModal('modal-etats'); getUiCoreCallbacks().openModulesSelectionModal?.(); return; }
    if (tgt.closest('#btn-etats-apply-template')) {
      const sel = bodyEl.querySelector<HTMLSelectElement>('#etats-template-select');
      const chosen = getEtatCycleTemplate(sel?.value || selectedTemplateId);
      selectedTemplateId = (chosen?.id || 'standard') as EtatCycleTemplateId;
      if ((AppState.refTables?.etats || []).length > 0 || Boolean(AppState.parametres?.etats_template_id)) {
        templateApplyMode = 'replace';
        templateConfirmStep = 1;
        renderEtatsManagerModal();
      } else {
        const next = activateEtatsModuleLocal(selectedTemplateId, 'replace');
        templateConfirmStep = 0;
        refreshAfterEtatsMutation();
        renderEtatsManagerModal();
        showToast(`Modèle « ${chosen?.nom || selectedTemplateId} » appliqué (${next.length} état(s)).`, 'success');
      }
      return;
    }
    if (tgt.closest('#btn-etats-tpl-step2')) { templateConfirmStep = 2; renderEtatsManagerModal(); return; }
    if (tgt.closest('#btn-etats-tpl-cancel')) { templateConfirmStep = 0; renderEtatsManagerModal(); return; }
    if (tgt.closest('#btn-etats-tpl-confirm')) {
      const next = applyEtatTemplateToActiveAgendaLocal(selectedTemplateId, templateApplyMode);
      templateConfirmStep = 0;
      pendingEtatDeleteId = null;
      refreshAfterEtatsMutation();
      renderEtatsManagerModal();
      showToast(`Modèle « ${getEtatCycleTemplate(selectedTemplateId)?.nom || selectedTemplateId} » appliqué (${next.length} état(s)).`, 'success');
      return;
    }
    const moveBtn = tgt.closest<HTMLButtonElement>('.btn-move-etat-up, .btn-move-etat-down');
    if (moveBtn?.dataset.etatId) {
      const arr = AppState.refTables?.etats || [];
      const idx = arr.findIndex((it) => it.id === moveBtn.dataset.etatId);
      if (moveBtn.classList.contains('btn-move-etat-up') && idx > 0) reorderEtats(moveBtn.dataset.etatId, arr[idx - 1].id, 'before');
      else if (moveBtn.classList.contains('btn-move-etat-down') && idx >= 0 && idx < arr.length - 1) reorderEtats(moveBtn.dataset.etatId, arr[idx + 1].id, 'after');
      return;
    }
    const palBtn = tgt.closest<HTMLButtonElement>('[data-etat-palette-toggle]');
    if (palBtn) {
      ev.stopPropagation();
      const key = palBtn.dataset.etatPaletteToggle || '';
      const grp = palBtn.closest<HTMLElement>('.ref-color-picker-group');
      const pop = grp?.querySelector<HTMLElement>('[data-etat-palette-popover]');
      if (!grp || !pop) return;
      const open = Boolean(pop.hidden);
      closeEtatPalettes(bodyEl, key);
      grp.classList.toggle('is-palette-open', open);
      palBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      pop.hidden = !open;
      return;
    }
    if (tgt.closest('[data-close-etat-palette]')) { ev.stopPropagation(); closeEtatPalettes(bodyEl); return; }
    const swBtn = tgt.closest<HTMLButtonElement>('.ref-color-swatch-btn');
    if (swBtn) {
      ev.stopPropagation();
      const key = swBtn.dataset.etatSwatchTarget || '';
      if (key) { syncColors(key, normalizeHexColor(swBtn.dataset.swatchHex, '#2563eb')); closeEtatPalettes(bodyEl); if (key !== '__new_etat__') upsertEtat(key); }
      return;
    }
    const saveBtn = tgt.closest<HTMLButtonElement>('.btn-save-etat-item');
    if (saveBtn?.dataset.etatId) { upsertEtat(saveBtn.dataset.etatId); return; }
    const delBtn = tgt.closest<HTMLButtonElement>('.btn-delete-etat-item');
    if (delBtn?.dataset.etatId) {
      const id = delBtn.dataset.etatId;
      const item = (AppState.refTables?.etats || []).find((it) => it.id === id);
      if (!item) return;
      if (countElementsUsingRefItem(AppState.elements, 'etats', item.id, item.nom) > 0) {
        pendingEtatDeleteId = pendingEtatDeleteId === id ? null : id;
        renderEtatsManagerModal();
      } else deleteEtat(id, null);
      return;
    }
    const confDel = tgt.closest<HTMLButtonElement>('.btn-confirm-etat-delete');
    if (confDel?.dataset.etatId) {
      const id = confDel.dataset.etatId;
      deleteEtat(id, bodyEl.querySelector<HTMLSelectElement>(`.etat-reassign-select[data-etat-id="${CSS.escape(id)}"]`)?.value || null);
      return;
    }
    if (tgt.closest('.btn-cancel-etat-delete')) { pendingEtatDeleteId = null; renderEtatsManagerModal(); return; }
    if (tgt.closest('#btn-etat-add')) upsertEtat(null);
  });

  bodyEl.addEventListener('change', (ev) => {
    const tgt = ev.target as HTMLElement | null;
    if (!tgt) return;
    if (tgt.id === 'etats-template-select') {
      selectedTemplateId = (getEtatCycleTemplate((tgt as HTMLSelectElement).value)?.id || 'standard') as EtatCycleTemplateId;
      if (templateConfirmStep > 0) { templateConfirmStep = 1; renderEtatsManagerModal(); }
      return;
    }
    if ((tgt as HTMLInputElement).name === 'etats-tpl-mode') { templateApplyMode = (tgt as HTMLInputElement).value === 'merge' ? 'merge' : 'replace'; return; }
    const key = tgt.closest<HTMLElement>('.ref-color-picker-group')?.dataset.etatColorGroup || '';
    if (tgt.classList.contains('param-ref-color') && key) {
      syncColors(key, normalizeHexColor((tgt as HTMLInputElement).value, '#2563eb'));
      if (key !== '__new_etat__') upsertEtat(key);
    } else if (tgt.classList.contains('param-ref-hex-input') && key) {
      const parsed = parseFlexibleHex((tgt as HTMLInputElement).value);
      if (parsed) { syncColors(key, parsed); if (key !== '__new_etat__') upsertEtat(key); }
    }
  });

  bodyEl.addEventListener('input', (ev) => {
    const tgt = ev.target as HTMLInputElement | null;
    const key = tgt?.classList.contains('param-ref-color') ? tgt.closest<HTMLElement>('.ref-color-picker-group')?.dataset.etatColorGroup : '';
    if (key && tgt) syncColors(key, normalizeHexColor(tgt.value, '#2563eb'));
  });
  bodyEl.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const tgt = ev.target as HTMLInputElement | null;
    if (tgt?.id === 'etat-new-name') { ev.preventDefault(); upsertEtat(null); }
    else if (tgt?.classList.contains('etat-edit-name') && tgt.dataset.etatId) { ev.preventDefault(); upsertEtat(tgt.dataset.etatId); }
  });
  bodyEl.addEventListener('mousedown', (ev) => {
    lastPointerDownOnInput = Boolean((ev.target as HTMLElement | null)?.closest?.('input, select, textarea, button, .ref-color-palette-popover'));
  });
  const getDragRow = (ev: Event) => (ev.target as HTMLElement | null)?.closest?.<HTMLElement>('.param-ref-row-wrap') || null;
  const isAfterRowMid = (ev: DragEvent, row: HTMLElement) => ev.clientY > row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
  bodyEl.addEventListener('dragstart', (ev) => {
    const row = getDragRow(ev);
    const id = row?.dataset.etatId || '';
    if (lastPointerDownOnInput || !row || !id) { ev.preventDefault(); return; }
    draggedEtatId = id;
    row.classList.add('is-ref-dragging');
    ev.dataTransfer?.setData('text/plain', id);
  });
  bodyEl.addEventListener('dragover', (ev) => {
    const row = getDragRow(ev);
    const tgtId = row?.dataset.etatId || '';
    if (!draggedEtatId || !row || !tgtId || tgtId === draggedEtatId) return;
    ev.preventDefault();
    const after = isAfterRowMid(ev, row);
    bodyEl.querySelectorAll('.param-ref-row-wrap').forEach((o) => { if (o !== row) o.classList.remove('ref-drag-over-before', 'ref-drag-over-after'); });
    row.classList.toggle('ref-drag-over-before', !after);
    row.classList.toggle('ref-drag-over-after', after);
  });
  bodyEl.addEventListener('drop', (ev) => {
    const row = getDragRow(ev);
    const tgtId = row?.dataset.etatId || '';
    const srcId = draggedEtatId;
    if (!srcId || !row) return;
    ev.preventDefault();
    const pos: 'before' | 'after' = isAfterRowMid(ev, row) ? 'after' : 'before';
    draggedEtatId = null;
    clearDrag();
    if (tgtId && srcId !== tgtId) reorderEtats(srcId, tgtId, pos);
  });
  bodyEl.addEventListener('dragend', () => { draggedEtatId = null; lastPointerDownOnInput = false; clearDrag(); });
}

export function openEtatsManagerModal(options?: { returnToParametres?: boolean }): void {
  if (typeof document === 'undefined') return;
  if (!isEtatsModuleEnabledLocal()) {
    unmountEtatsManagerModal();
    showToast("Le module « États personnalisés » est désactivé sur cet agenda. Activez-le ici.", 'info');
    getUiCoreCallbacks().openModulesSelectionModal?.();
    return;
  }
  returnToParametresMode = Boolean(options?.returnToParametres);
  pendingEtatDeleteId = null;
  templateConfirmStep = 0;
  selectedTemplateId = (getEtatCycleTemplate(String(AppState.parametres?.etats_template_id || ''))?.id || 'standard') as EtatCycleTemplateId;
  mountEtatsManagerModalDom();
  renderEtatsManagerModal();
  openModal('modal-etats');
}

registerUiCoreCallbacks({
  openEtatsManagerModal: () => openEtatsManagerModal(),
  unmountEtatsManagerModal,
});
