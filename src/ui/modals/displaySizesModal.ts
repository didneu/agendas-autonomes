/**
 * @file src/ui/modals/displaySizesModal.ts
 * @description Modale dédiée `#modal-display-sizes` pilotant les 4 groupes indépendants de tailles d'affichage :
 * 1) Boutons du menu (`75%`..`150%`, pas `5%`),
 * 2) Boutons & badges des éléments dans toutes les vues (`75%`..`150%`, pas `5%`),
 * 3) Cases à cocher (`18px`..`44px`, pas `2px`),
 * 4) Boutons de pliage/dépliage (`20px`..`48px`, pas `2px`),
 * avec aperçu temps réel, autosauvegarde instantanée et réinitialisations individuelles ou globale.
 */

import {
  DEFAULT_MENU_BUTTON_SCALE,
  MIN_MENU_BUTTON_SCALE,
  MAX_MENU_BUTTON_SCALE,
  DEFAULT_ELEMENT_BADGE_BUTTON_SCALE,
  MIN_ELEMENT_BADGE_BUTTON_SCALE,
  MAX_ELEMENT_BADGE_BUTTON_SCALE,
  DEFAULT_CHECKBOX_SIZE,
  MIN_CHECKBOX_SIZE,
  MAX_CHECKBOX_SIZE,
  DEFAULT_COLLAPSE_BUTTON_SIZE,
  MIN_COLLAPSE_BUTTON_SIZE,
  MAX_COLLAPSE_BUTTON_SIZE,
} from '../../logic.ts';

import { AppState, registerUiCoreCallbacks } from '../core/appStateStore.ts';
import {
  normalizeMenuButtonScaleLocal,
  normalizeElementBadgeButtonScaleLocal,
  normalizeCheckboxSizeLocal,
  normalizeCollapseButtonSizeLocal,
  stepMenuButtonScaleLocal,
  stepElementBadgeButtonScaleLocal,
  stepCheckboxSizeLocal,
  stepCollapseButtonSizeLocal,
  persistMenuButtonScale,
  persistElementBadgeButtonScale,
  persistCheckboxSize,
  persistCollapseButtonSize,
  resetAllDisplaySizes,
} from '../core/themeAndTypographyUi.ts';
import { openModal, closeModal } from './modalManager.ts';

let displaySizesModalBound = false;

export function syncDisplaySizesModalUI(): void {
  if (typeof document === 'undefined') return;
  const menuScale = normalizeMenuButtonScaleLocal(
    AppState?.parametres?.menu_button_scale,
    DEFAULT_MENU_BUTTON_SCALE
  );
  const elemBadgeScale = normalizeElementBadgeButtonScaleLocal(
    AppState?.parametres?.element_badge_button_scale,
    DEFAULT_ELEMENT_BADGE_BUTTON_SCALE
  );
  const checkboxSize = normalizeCheckboxSizeLocal(
    AppState?.parametres?.checkbox_size,
    DEFAULT_CHECKBOX_SIZE
  );
  const collapseSize = normalizeCollapseButtonSizeLocal(
    AppState?.parametres?.collapse_button_size,
    DEFAULT_COLLAPSE_BUTTON_SIZE
  );

  const menuRange = document.getElementById('display-size-menu-range') as HTMLInputElement | null;
  if (menuRange) menuRange.value = String(menuScale);
  const menuVal = document.getElementById('display-size-menu-value');
  if (menuVal) menuVal.textContent = `${menuScale}%`;
  const menuDec = document.getElementById('btn-display-size-menu-dec') as HTMLButtonElement | null;
  if (menuDec) menuDec.disabled = menuScale <= MIN_MENU_BUTTON_SCALE;
  const menuInc = document.getElementById('btn-display-size-menu-inc') as HTMLButtonElement | null;
  if (menuInc) menuInc.disabled = menuScale >= MAX_MENU_BUTTON_SCALE;
  const menuReset = document.getElementById('btn-display-size-menu-reset') as HTMLButtonElement | null;
  if (menuReset) menuReset.disabled = menuScale === DEFAULT_MENU_BUTTON_SCALE;

  const elemRange = document.getElementById(
    'display-size-element-badge-range'
  ) as HTMLInputElement | null;
  if (elemRange) elemRange.value = String(elemBadgeScale);
  const elemVal = document.getElementById('display-size-element-badge-value');
  if (elemVal) elemVal.textContent = `${elemBadgeScale}%`;
  const elemDec = document.getElementById(
    'btn-display-size-element-badge-dec'
  ) as HTMLButtonElement | null;
  if (elemDec) elemDec.disabled = elemBadgeScale <= MIN_ELEMENT_BADGE_BUTTON_SCALE;
  const elemInc = document.getElementById(
    'btn-display-size-element-badge-inc'
  ) as HTMLButtonElement | null;
  if (elemInc) elemInc.disabled = elemBadgeScale >= MAX_ELEMENT_BADGE_BUTTON_SCALE;
  const elemReset = document.getElementById(
    'btn-display-size-element-badge-reset'
  ) as HTMLButtonElement | null;
  if (elemReset) elemReset.disabled = elemBadgeScale === DEFAULT_ELEMENT_BADGE_BUTTON_SCALE;

  const chkRange = document.getElementById('display-size-checkbox-range') as HTMLInputElement | null;
  if (chkRange) chkRange.value = String(checkboxSize);
  const chkVal = document.getElementById('display-size-checkbox-value');
  if (chkVal) chkVal.textContent = `${checkboxSize}px`;
  const chkDec = document.getElementById('btn-display-size-checkbox-dec') as HTMLButtonElement | null;
  if (chkDec) chkDec.disabled = checkboxSize <= MIN_CHECKBOX_SIZE;
  const chkInc = document.getElementById('btn-display-size-checkbox-inc') as HTMLButtonElement | null;
  if (chkInc) chkInc.disabled = checkboxSize >= MAX_CHECKBOX_SIZE;
  const chkReset = document.getElementById('btn-display-size-checkbox-reset') as HTMLButtonElement | null;
  if (chkReset) chkReset.disabled = checkboxSize === DEFAULT_CHECKBOX_SIZE;

  const colRange = document.getElementById('display-size-collapse-range') as HTMLInputElement | null;
  if (colRange) colRange.value = String(collapseSize);
  const colVal = document.getElementById('display-size-collapse-value');
  if (colVal) colVal.textContent = `${collapseSize}px`;
  const colDec = document.getElementById('btn-display-size-collapse-dec') as HTMLButtonElement | null;
  if (colDec) colDec.disabled = collapseSize <= MIN_COLLAPSE_BUTTON_SIZE;
  const colInc = document.getElementById('btn-display-size-collapse-inc') as HTMLButtonElement | null;
  if (colInc) colInc.disabled = collapseSize >= MAX_COLLAPSE_BUTTON_SIZE;
  const colReset = document.getElementById('btn-display-size-collapse-reset') as HTMLButtonElement | null;
  if (colReset) colReset.disabled = collapseSize === DEFAULT_COLLAPSE_BUTTON_SIZE;

  const resetAllBtn = document.getElementById('btn-display-sizes-reset-all') as HTMLButtonElement | null;
  if (resetAllBtn) {
    resetAllBtn.disabled =
      menuScale === DEFAULT_MENU_BUTTON_SCALE &&
      elemBadgeScale === DEFAULT_ELEMENT_BADGE_BUTTON_SCALE &&
      checkboxSize === DEFAULT_CHECKBOX_SIZE &&
      collapseSize === DEFAULT_COLLAPSE_BUTTON_SIZE;
  }
}

export function openDisplaySizesModal(): void {
  syncDisplaySizesModalUI();
  openModal('modal-display-sizes');
}

export function bindDisplaySizesModalEvents(): void {
  if (typeof document === 'undefined' || displaySizesModalBound) return;
  displaySizesModalBound = true;

  document.getElementById('btn-header-display-sizes')?.addEventListener('click', (e) => {
    if (document.body?.classList.contains('is-header-dnd-active')) return;
    e.preventDefault();
    e.stopPropagation();
    openDisplaySizesModal();
  });

  document.getElementById('menu-btn-display-sizes')?.addEventListener('click', () => {
    closeModal('modal-main-menu');
    openDisplaySizesModal();
  });

  const menuRange = document.getElementById('display-size-menu-range') as HTMLInputElement | null;
  menuRange?.addEventListener('input', () => {
    persistMenuButtonScale(menuRange.value, { save: true });
  });
  menuRange?.addEventListener('change', () => {
    persistMenuButtonScale(menuRange.value, { save: true });
  });

  document.getElementById('btn-display-size-menu-dec')?.addEventListener('click', () => {
    const next = stepMenuButtonScaleLocal(AppState?.parametres?.menu_button_scale, -1);
    persistMenuButtonScale(next, { save: true });
  });
  document.getElementById('btn-display-size-menu-inc')?.addEventListener('click', () => {
    const next = stepMenuButtonScaleLocal(AppState?.parametres?.menu_button_scale, 1);
    persistMenuButtonScale(next, { save: true });
  });
  document.getElementById('btn-display-size-menu-reset')?.addEventListener('click', () => {
    persistMenuButtonScale(DEFAULT_MENU_BUTTON_SCALE, { save: true, showFeedback: true });
  });

  const elemRange = document.getElementById(
    'display-size-element-badge-range'
  ) as HTMLInputElement | null;
  elemRange?.addEventListener('input', () => {
    persistElementBadgeButtonScale(elemRange.value, { save: true });
  });
  elemRange?.addEventListener('change', () => {
    persistElementBadgeButtonScale(elemRange.value, { save: true });
  });

  document.getElementById('btn-display-size-element-badge-dec')?.addEventListener('click', () => {
    const next = stepElementBadgeButtonScaleLocal(
      AppState?.parametres?.element_badge_button_scale,
      -1
    );
    persistElementBadgeButtonScale(next, { save: true });
  });
  document.getElementById('btn-display-size-element-badge-inc')?.addEventListener('click', () => {
    const next = stepElementBadgeButtonScaleLocal(
      AppState?.parametres?.element_badge_button_scale,
      1
    );
    persistElementBadgeButtonScale(next, { save: true });
  });
  document.getElementById('btn-display-size-element-badge-reset')?.addEventListener('click', () => {
    persistElementBadgeButtonScale(DEFAULT_ELEMENT_BADGE_BUTTON_SCALE, {
      save: true,
      showFeedback: true,
    });
  });

  const chkRange = document.getElementById('display-size-checkbox-range') as HTMLInputElement | null;
  chkRange?.addEventListener('input', () => {
    persistCheckboxSize(chkRange.value, { save: true });
  });
  chkRange?.addEventListener('change', () => {
    persistCheckboxSize(chkRange.value, { save: true });
  });

  document.getElementById('btn-display-size-checkbox-dec')?.addEventListener('click', () => {
    const next = stepCheckboxSizeLocal(AppState?.parametres?.checkbox_size, -1);
    persistCheckboxSize(next, { save: true });
  });
  document.getElementById('btn-display-size-checkbox-inc')?.addEventListener('click', () => {
    const next = stepCheckboxSizeLocal(AppState?.parametres?.checkbox_size, 1);
    persistCheckboxSize(next, { save: true });
  });
  document.getElementById('btn-display-size-checkbox-reset')?.addEventListener('click', () => {
    persistCheckboxSize(DEFAULT_CHECKBOX_SIZE, { save: true, showFeedback: true });
  });

  const colRange = document.getElementById('display-size-collapse-range') as HTMLInputElement | null;
  colRange?.addEventListener('input', () => {
    persistCollapseButtonSize(colRange.value, { save: true });
  });
  colRange?.addEventListener('change', () => {
    persistCollapseButtonSize(colRange.value, { save: true });
  });

  document.getElementById('btn-display-size-collapse-dec')?.addEventListener('click', () => {
    const next = stepCollapseButtonSizeLocal(AppState?.parametres?.collapse_button_size, -1);
    persistCollapseButtonSize(next, { save: true });
  });
  document.getElementById('btn-display-size-collapse-inc')?.addEventListener('click', () => {
    const next = stepCollapseButtonSizeLocal(AppState?.parametres?.collapse_button_size, 1);
    persistCollapseButtonSize(next, { save: true });
  });
  document.getElementById('btn-display-size-collapse-reset')?.addEventListener('click', () => {
    persistCollapseButtonSize(DEFAULT_COLLAPSE_BUTTON_SIZE, { save: true, showFeedback: true });
  });

  document.getElementById('btn-display-sizes-reset-all')?.addEventListener('click', () => {
    resetAllDisplaySizes({ save: true, showFeedback: true });
  });

  syncDisplaySizesModalUI();
}

registerUiCoreCallbacks({
  syncDisplaySizesModalUI,
  openDisplaySizesModal,
});
