/**
 * @file src/ui/modals/modulesSelectionModal.ts
 * @description Modale dédiée `#modal-modules-selection` permettant d'activer/désactiver les modules réels
 * par agenda (à commencer par « États personnalisés »), avec choix du modèle initial à l'activation et
 * double confirmation visuelle intégrée avant purge lors de la désactivation (zéro bouton grisé factice).
 */

import {
  ARCHETYPE_MODULES_CATALOG,
  ETAT_CYCLE_TEMPLATES,
  defaultIncrementalProjectionCache,
  getEtatCycleTemplate,
  normalizeEnabledModuleIds,
  type EtatCycleTemplateId,
} from '../../logic.ts';

import {
  AppState,
  INITIAL_PARAMETRES,
  activateEtatsModuleLocal,
  deactivateAndPurgeEtatsModuleLocal,
  escapeHtml,
  getUiCoreCallbacks,
  isEtatsModuleEnabledLocal,
  registerUiCoreCallbacks,
  showToast,
  syncRefTablesAndElements,
} from '../core/appStateStore.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';
import { saveStateToStorage } from '../core/persistenceAndSyncUi.ts';
import { isDarkThemeActive } from '../core/themeAndTypographyUi.ts';
import { renderActiveView } from '../views/listAndDailyViews.ts';
import { closeModal, openModal, registerModalCloseHook } from './modalManager.ts';

let modulesSelectionEventsBound = false;
let deactivateConfirmStep: 0 | 1 | 2 = 0;
let selectedInitTemplateId: EtatCycleTemplateId = 'standard';
let returnToParametresOnClose = false;

function resolveInitialTemplateChoice(): EtatCycleTemplateId {
  const existing = String(AppState.parametres?.etats_template_id || '').trim();
  const tpl = getEtatCycleTemplate(existing);
  return (tpl?.id || 'standard') as EtatCycleTemplateId;
}

function getElementsWithEtatCount(): number {
  return (AppState.elements || []).filter(
    (el) => el && !el.isVirtualRecurrence && (Boolean(el.etatId) || Boolean(el.etat))
  ).length;
}

function enableEtatsPreservingExisting(): void {
  if (!AppState.parametres || typeof AppState.parametres !== 'object') {
    AppState.parametres = { ...INITIAL_PARAMETRES };
  }
  const nextModules = normalizeEnabledModuleIds(AppState.parametres.enabled_modules);
  if (!nextModules.includes('etats_personnalises')) {
    nextModules.push('etats_personnalises');
  }
  AppState.parametres.enabled_modules = nextModules;
  if (!AppState.parametres.etats_template_id) {
    AppState.parametres.etats_template_id = selectedInitTemplateId;
  }
  syncRefTablesAndElements();
  defaultIncrementalProjectionCache.clear();
  AppState.dirty = true;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  win?.OfflineDB?.markDirty?.();
  const cb = getUiCoreCallbacks();
  cb.syncModuleVisibilityInDom?.();
  cb.refreshDynamicRefControls?.();
  cb.refreshMultiCriteriaFilterUI?.();
  cb.updateHeaderUI?.();
  cb.updateCounters?.();
  renderActiveView();
  void saveStateToStorage({ markDirty: true, immediate: true });
}

export function renderModulesSelectionModal(): void {
  if (typeof document === 'undefined') return;
  const bodyEl = document.getElementById('modules-selection-body');
  if (!bodyEl) return;

  const agendaName = String(AppState.parametres?.liste_nom || '').trim() || 'Mon agenda';
  const etatsEnabled = isEtatsModuleEnabledLocal();
  const existingEtats = Array.isArray(AppState.refTables?.etats) ? AppState.refTables.etats : [];
  const usedElementsCount = getElementsWithEtatCount();
  const isDark = isDarkThemeActive();

  const activeTemplateObj = AppState.parametres?.etats_template_id
    ? getEtatCycleTemplate(AppState.parametres.etats_template_id)
    : null;

  const templateOptionsHtml = ETAT_CYCLE_TEMPLATES.map((tpl) => {
    const selectedAttr = tpl.id === selectedInitTemplateId ? 'selected' : '';
    const countTxt =
      tpl.items.length === 0 ? 'aucun état prérempli' : `${tpl.items.length} états`;
    return `<option value="${escapeHtml(tpl.id)}" ${selectedAttr}>${escapeHtml(tpl.nom)} — ${escapeHtml(countTxt)}</option>`;
  }).join('');

  const previewTemplate = getEtatCycleTemplate(selectedInitTemplateId) || ETAT_CYCLE_TEMPLATES[0];
  const previewTagsHtml =
    previewTemplate.items.length === 0
      ? `<span style="font-size: 12px; color: var(--color-text-muted); font-style: italic;">Liste vide à construire librement après activation.</span>`
      : previewTemplate.items
          .map(
            (it) =>
              `<span style="display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; background: ${escapeHtml(it.couleur || '#475569')}; color: #ffffff;">${escapeHtml(it.nom)}</span>`
          )
          .join('');

  const activeBadgeStyle = isDark
    ? 'background: rgba(16, 185, 129, 0.2); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.45);'
    : 'background: #dcfce7; color: #14532d; border: 1px solid #86efac;';
  const inactiveBadgeStyle = isDark
    ? 'background: rgba(148, 163, 184, 0.18); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.35);'
    : 'background: #e2e8f0; color: #1e293b; border: 1px solid #94a3b8;';
  const warnBoxStyle = isDark
    ? 'background: rgba(239, 68, 68, 0.14); border: 1.5px solid rgba(248, 113, 113, 0.55); color: var(--color-text);'
    : 'background: #fef2f2; border: 1.5px solid #dc2626; color: #450a0a;';
  const step1BoxStyle = isDark
    ? 'background: rgba(245, 158, 11, 0.14); border: 1.5px solid rgba(251, 191, 36, 0.55); color: var(--color-text);'
    : 'background: #fffbeb; border: 1.5px solid #b45309; color: #451a03;';

  const modulesHtml = ARCHETYPE_MODULES_CATALOG.map((mod) => {
    if (mod.id !== 'etats_personnalises') return '';

    let actionAreaHtml = '';
    if (!etatsEnabled) {
      actionAreaHtml = `
        <div style="margin-top: 12px; display: flex; flex-direction: column; gap: 10px;">
          ${
            existingEtats.length > 0
              ? `<div style="padding: 8px 10px; border-radius: 8px; border: 1px solid var(--color-border); background: var(--color-bg-alt, var(--color-bg)); font-size: 12.5px; color: var(--color-text);">
                  <strong>${existingEtats.length} état${existingEtats.length > 1 ? 's' : ''}</strong> déjà présent${existingEtats.length > 1 ? 's' : ''} sur cet agenda seront conservés lors de la réactivation.
                </div>`
              : `<div class="form-group" style="margin: 0; flex-direction: column; align-items: stretch; gap: 6px;">
                  <label class="form-label" for="mod-etats-init-template" style="margin: 0;">Modèle initial d'états</label>
                  <select id="mod-etats-init-template" class="form-select">${templateOptionsHtml}</select>
                  <div style="display: flex; flex-wrap: wrap; gap: 6px; padding-top: 2px;">${previewTagsHtml}</div>
                </div>`
          }
          <div style="display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="btn btn-primary" id="btn-mod-etats-activate">
              ${clayIconSvg('25B', { size: 18 })} Activer « États personnalisés »
            </button>
          </div>
        </div>
      `;
    } else {
      let confirmBlockHtml = '';
      if (deactivateConfirmStep === 1) {
        confirmBlockHtml = `
          <div id="mod-etats-deactivate-confirm-box" style="margin-top: 12px; padding: 12px; border-radius: 10px; ${step1BoxStyle}">
            <div style="font-weight: 700; margin-bottom: 6px;">
              ⚠️ Étape 1 / 2 — Avertissement avant désactivation
            </div>
            <p style="margin: 0 0 10px 0; font-size: 13px; line-height: 1.45;">
              Désactiver le module « États personnalisés » sur l'agenda <strong>« ${escapeHtml(agendaName)} »</strong> supprimera
              <strong>${existingEtats.length} état${existingEtats.length > 1 ? 's' : ''}</strong> défini${existingEtats.length > 1 ? 's' : ''}
              et retirera l'état sur <strong>${usedElementsCount} élément${usedElementsCount > 1 ? 's' : ''}</strong>.
              Les 7 statuts système et vos éléments restent intacts.
            </p>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-mod-etats-deactivate-cancel">Annuler</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-mod-etats-deactivate-step2">Continuer vers la confirmation finale</button>
            </div>
          </div>
        `;
      } else if (deactivateConfirmStep === 2) {
        confirmBlockHtml = `
          <div id="mod-etats-deactivate-confirm-box" style="margin-top: 12px; padding: 12px; border-radius: 10px; ${warnBoxStyle}">
            <div style="font-weight: 700; margin-bottom: 6px;">
              🛑 Étape 2 / 2 — Confirmation finale irréversible
            </div>
            <p style="margin: 0 0 10px 0; font-size: 13px; line-height: 1.45;">
              Confirmez-vous la désactivation définitive du module « États personnalisés » et la purge de ses données pour l'agenda
              <strong>« ${escapeHtml(agendaName)} »</strong> ?
            </p>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-mod-etats-deactivate-cancel">Annuler</button>
              <button type="button" class="btn btn-danger btn-sm" id="btn-mod-etats-deactivate-confirm">Confirmer la purge et désactiver</button>
            </div>
          </div>
        `;
      }

      actionAreaHtml = `
        <div style="margin-top: 12px; display: flex; flex-direction: column; gap: 10px;">
          <div style="font-size: 12.5px; color: var(--color-text-muted); line-height: 1.45;">
            <div><strong>${existingEtats.length}</strong> état${existingEtats.length > 1 ? 's' : ''} configuré${existingEtats.length > 1 ? 's' : ''} · <strong>${usedElementsCount}</strong> élément${usedElementsCount > 1 ? 's' : ''} associé${usedElementsCount > 1 ? 's' : ''}</div>
            ${
              activeTemplateObj
                ? `<div>Modèle actif : <strong>${escapeHtml(activeTemplateObj.nom)}</strong></div>`
                : ''
            }
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-mod-etats-configure">
              ${clayIconSvg('57B', { size: 16 })} Configurer les États…
            </button>
            ${
              deactivateConfirmStep === 0
                ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-mod-etats-deactivate-step1">Désactiver et purger ce module…</button>`
                : ''
            }
          </div>
          ${confirmBlockHtml}
        </div>
      `;
    }

    return `
      <article style="border: 1px solid var(--color-border); border-radius: 12px; padding: 14px; background: var(--color-bg-card, var(--color-surface));">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="display: inline-flex; width: 30px; height: 30px; flex-shrink: 0;">${clayIconSvg('19B', { size: 30 })}</span>
            <div>
              <h4 style="margin: 0; font-size: 15px; color: var(--color-text);">${escapeHtml(mod.titre)}</h4>
            </div>
          </div>
          <span style="padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; ${etatsEnabled ? activeBadgeStyle : inactiveBadgeStyle}">
            ${etatsEnabled ? '✓ Actif' : 'Désactivé'}
          </span>
        </div>
        <p style="margin: 10px 0 0 0; font-size: 13px; line-height: 1.5; color: var(--color-text-muted);">
          ${escapeHtml(mod.description)}
        </p>
        ${actionAreaHtml}
      </article>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <div style="padding: 10px 12px; border-radius: 10px; border: 1px solid var(--color-border); background: var(--color-bg-alt, var(--color-bg)); display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
        <div style="font-size: 13.5px; color: var(--color-text);">
          Agenda actif : <strong id="modules-active-agenda-name">${escapeHtml(agendaName)}</strong>
        </div>
        <span style="font-size: 12px; color: var(--color-text-muted);">
          Les modules activés sont enregistrés indépendamment pour chaque agenda.
        </span>
      </div>
      ${modulesHtml}
    </div>
  `;

  bindModulesSelectionModalEvents();
}

export function bindModulesSelectionModalEvents(): void {
  if (typeof document === 'undefined') return;
  const bodyEl = document.getElementById('modules-selection-body');
  if (!bodyEl) return;

  if (!modulesSelectionEventsBound) {
    modulesSelectionEventsBound = true;
    registerModalCloseHook((modalId) => {
      if (modalId === 'modal-modules-selection') {
        deactivateConfirmStep = 0;
        const shouldReturn = returnToParametresOnClose;
        returnToParametresOnClose = false;
        if (shouldReturn && typeof document !== 'undefined') {
          openModal('modal-parametres');
        }
      }
    });
  }

  const initTplSel = bodyEl.querySelector<HTMLSelectElement>('#mod-etats-init-template');
  initTplSel?.addEventListener('change', () => {
    const chosen = getEtatCycleTemplate(initTplSel.value);
    selectedInitTemplateId = (chosen?.id || 'standard') as EtatCycleTemplateId;
    renderModulesSelectionModal();
  });

  bodyEl.querySelector<HTMLButtonElement>('#btn-mod-etats-activate')?.addEventListener('click', () => {
    const existing = Array.isArray(AppState.refTables?.etats) ? AppState.refTables.etats : [];
    if (existing.length > 0) {
      enableEtatsPreservingExisting();
      deactivateConfirmStep = 0;
      renderModulesSelectionModal();
      showToast(
        `Module « États personnalisés » activé (${existing.length} état(s) existant(s) conservé(s)).`,
        'success'
      );
      return;
    }
    const tplSelect = bodyEl.querySelector<HTMLSelectElement>('#mod-etats-init-template');
    const chosenId = (getEtatCycleTemplate(tplSelect?.value || selectedInitTemplateId)?.id ||
      'standard') as EtatCycleTemplateId;
    selectedInitTemplateId = chosenId;
    const created = activateEtatsModuleLocal(chosenId, 'replace');
    deactivateConfirmStep = 0;
    renderActiveView();
    void saveStateToStorage({ markDirty: true, immediate: true });
    renderModulesSelectionModal();
    const tplLabel = getEtatCycleTemplate(chosenId)?.nom || chosenId;
    showToast(
      created.length > 0
        ? `Module « États personnalisés » activé avec le modèle « ${tplLabel} » (${created.length} état(s)).`
        : `Module « États personnalisés » activé avec le modèle « ${tplLabel} ».`,
      'success'
    );
  });

  bodyEl.querySelector<HTMLButtonElement>('#btn-mod-etats-configure')?.addEventListener('click', () => {
    const returnParam = returnToParametresOnClose;
    returnToParametresOnClose = false;
    closeModal('modal-modules-selection');
    const cb = getUiCoreCallbacks();
    if (cb.openEtatsManagerModal) {
      (cb.openEtatsManagerModal as (opts?: { returnToParametres?: boolean }) => void)({
        returnToParametres: returnParam,
      });
    }
  });

  bodyEl
    .querySelector<HTMLButtonElement>('#btn-mod-etats-deactivate-step1')
    ?.addEventListener('click', () => {
      deactivateConfirmStep = 1;
      renderModulesSelectionModal();
    });

  bodyEl
    .querySelector<HTMLButtonElement>('#btn-mod-etats-deactivate-step2')
    ?.addEventListener('click', () => {
      deactivateConfirmStep = 2;
      renderModulesSelectionModal();
    });

  bodyEl
    .querySelector<HTMLButtonElement>('#btn-mod-etats-deactivate-cancel')
    ?.addEventListener('click', () => {
      deactivateConfirmStep = 0;
      renderModulesSelectionModal();
    });

  bodyEl
    .querySelector<HTMLButtonElement>('#btn-mod-etats-deactivate-confirm')
    ?.addEventListener('click', () => {
      deactivateAndPurgeEtatsModuleLocal();
      deactivateConfirmStep = 0;
      renderActiveView();
      void saveStateToStorage({ markDirty: true, immediate: true });
      renderModulesSelectionModal();
      showToast(
        'Module « États personnalisés » désactivé et états purgés pour cet agenda.',
        'info'
      );
    });
}

export function openModulesSelectionModal(options?: { returnToParametres?: boolean }): void {
  if (typeof document === 'undefined') return;
  deactivateConfirmStep = 0;
  selectedInitTemplateId = resolveInitialTemplateChoice();
  returnToParametresOnClose = Boolean(options?.returnToParametres);
  renderModulesSelectionModal();
  openModal('modal-modules-selection');
}

registerUiCoreCallbacks({
  openModulesSelectionModal: () => openModulesSelectionModal(),
});
