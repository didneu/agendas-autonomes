/**
 * @file src/ui/modals/modalManager.ts
 * @description Ouverture et fermeture standardisées des modales, crochets de nettoyage découplés,
 * gestion de la pile Échap universelle et modale de confirmation de suppression (Corbeille / Définitive).
 */

import { TRASH_ICON_SVG_HTML, registerUiCoreCallbacks } from '../core/appStateStore.ts';
import { clayIconSvg } from '../core/clay3dIcons.ts';
import { notifyPersonModalOpenedForDraft } from '../core/formDraftPersistenceUi.ts';

export type ModalCloseHook = (modalId: string) => void;
export type ConfirmDeleteMode = 'trash' | 'permanent';
export type ConfirmDeleteCallback = (mode: ConfirmDeleteMode) => void | Promise<void>;

export interface ConfirmModalOptions {
  allowTrashChoice?: boolean;
  variant?: 'delete' | 'reset';
  title?: string;
  confirmLabel?: string;
}

const modalCloseHooks = new Set<ModalCloseHook>();

let pendingDeleteCallback: ConfirmDeleteCallback | null = null;
let pendingDeleteAllowTrashChoice = false;
let pendingConfirmVariant: 'delete' | 'reset' = 'delete';
let pendingConfirmCustomLabel = '';
let modalManagerEventsBound = false;

export function registerModalCloseHook(hook: ModalCloseHook): void {
  if (typeof hook === 'function') {
    modalCloseHooks.add(hook);
  }
}

export function syncAutoExpandTextarea(ta: HTMLTextAreaElement | null | undefined): void {
  if (!ta || ta.readOnly) return;
  const vh =
    typeof window !== 'undefined' && Number(window.innerHeight) > 0 ? window.innerHeight : 800;
  const maxPx = Math.max(120, Math.floor(vh * 0.5));
  ta.style.height = 'auto';
  const scrollH = ta.scrollHeight || 0;
  if (scrollH <= 0) {
    ta.style.height = '';
    ta.style.overflowY = 'auto';
    return;
  }
  const clamped = Math.min(Math.max(36, scrollH + 2), maxPx);
  ta.style.height = `${clamped}px`;
  ta.style.overflowY = 'auto';
}

export function syncModalAutoExpandTextareas(root?: ParentNode | null): void {
  if (typeof document === 'undefined') return;
  const scope: ParentNode = root || document;
  scope.querySelectorAll<HTMLTextAreaElement>('textarea:not([readonly])').forEach((ta) => {
    syncAutoExpandTextarea(ta);
  });
}

export function openModal(id: string): void {
  if (typeof document === 'undefined' || !id) return;
  const el = document.getElementById(id);
  if (!el) return;
  const win = typeof window !== 'undefined' ? (window as any) : undefined;
  if (id === 'modal-main-menu' && typeof win?.__prepareMainMenuOnOpen === 'function') {
    win.__prepareMainMenuOnOpen();
  }
  el.classList.add('is-open');
  if (id === 'modal-personnes') {
    notifyPersonModalOpenedForDraft();
  }
  syncModalAutoExpandTextareas(el);
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => syncModalAutoExpandTextareas(el));
  }
}

export function closeModal(id: string): void {
  if (!id) return;
  modalCloseHooks.forEach((hook) => {
    try {
      hook(id);
    } catch {
      // Ignore cleanup hook errors so modal always closes cleanly
    }
  });
  if (id === 'modal-confirm-delete') {
    pendingDeleteCallback = null;
    pendingDeleteAllowTrashChoice = false;
    pendingConfirmVariant = 'delete';
    pendingConfirmCustomLabel = '';
  }
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (el) el.classList.remove('is-open');
}

export function syncDeleteModeUI(): void {
  if (typeof document === 'undefined') return;
  const trashRadio = document.getElementById('delete-mode-trash') as HTMLInputElement | null;
  const permRadio = document.getElementById('delete-mode-permanent') as HTMLInputElement | null;
  const trashLbl = document.getElementById('label-delete-mode-trash');
  const permLbl = document.getElementById('label-delete-mode-permanent');
  const proceedBtn = document.getElementById('btn-confirm-delete-proceed');
  const titleEl = document.getElementById('modal-confirm-delete-title');
  const noteEl = document.getElementById('modal-confirm-delete-security-note');
  const isPerm = Boolean(permRadio && permRadio.checked);
  if (trashLbl) trashLbl.classList.toggle('is-selected', Boolean(trashRadio && trashRadio.checked));
  if (permLbl) permLbl.classList.toggle('is-selected', isPerm);

  if (pendingConfirmVariant === 'reset') {
    if (noteEl) noteEl.style.display = 'none';
    if (proceedBtn) {
      proceedBtn.classList.remove('btn-danger', 'btn-secondary');
      proceedBtn.classList.add('btn-primary');
      const rawLabel = pendingConfirmCustomLabel || 'Réinitialiser';
      const cleanLabel = rawLabel.replace(/^[↺🔄]\s*/u, '').trim() || 'Réinitialiser';
      proceedBtn.innerHTML = `${clayIconSvg('41B')} <span>${cleanLabel.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>`;
      proceedBtn.title = cleanLabel;
      proceedBtn.setAttribute('aria-label', cleanLabel);
    }
    return;
  }

  if (titleEl && !titleEl.dataset.customTitleActive) {
    titleEl.textContent = '⚠️ Confirmer la suppression';
    titleEl.style.color = 'var(--color-danger-text, #ef4444)';
  }
  if (noteEl) noteEl.style.display = '';

  if (proceedBtn) {
    proceedBtn.classList.remove('btn-primary');
    if (pendingDeleteAllowTrashChoice) {
      if (isPerm) {
        proceedBtn.classList.add('btn-danger');
        proceedBtn.classList.remove('btn-secondary');
        proceedBtn.innerHTML = `${TRASH_ICON_SVG_HTML} <span>Supprimer définitivement</span>`;
        proceedBtn.title = 'Supprimer définitivement cet enregistrement';
      } else {
        proceedBtn.classList.remove('btn-danger');
        proceedBtn.classList.add('btn-secondary');
        proceedBtn.innerHTML = `${TRASH_ICON_SVG_HTML} <span>Vers la corbeille</span>`;
        proceedBtn.title = 'Envoyer vers la corbeille';
      }
      proceedBtn.setAttribute('aria-label', proceedBtn.title);
    } else {
      proceedBtn.classList.remove('btn-danger');
      proceedBtn.classList.add('btn-secondary');
      proceedBtn.innerHTML = `${TRASH_ICON_SVG_HTML} <span>Confirmer</span>`;
      proceedBtn.title = 'Confirmer la suppression';
      proceedBtn.setAttribute('aria-label', 'Confirmer la suppression');
    }
  }
}

export function openConfirmDeleteModal(
  message: string,
  onConfirm: ConfirmDeleteCallback,
  options: ConfirmModalOptions = {}
): void {
  if (typeof document === 'undefined') return;
  const msgEl = document.getElementById('modal-confirm-delete-message');
  if (msgEl) msgEl.textContent = message;
  pendingDeleteCallback = onConfirm;
  pendingConfirmVariant = options?.variant === 'reset' ? 'reset' : 'delete';
  pendingConfirmCustomLabel = typeof options?.confirmLabel === 'string' ? options.confirmLabel.trim() : '';
  pendingDeleteAllowTrashChoice =
    pendingConfirmVariant === 'delete' && Boolean(options && options.allowTrashChoice);
  const titleEl = document.getElementById('modal-confirm-delete-title');
  if (titleEl) {
    if (pendingConfirmVariant === 'reset') {
      titleEl.dataset.customTitleActive = '1';
      titleEl.textContent = options?.title?.trim() || '↺ Confirmer la réinitialisation';
      titleEl.style.color = 'var(--color-primary)';
    } else if (options?.title?.trim()) {
      titleEl.dataset.customTitleActive = '1';
      titleEl.textContent = options.title.trim();
      titleEl.style.color = 'var(--color-danger-text, #ef4444)';
    } else {
      delete titleEl.dataset.customTitleActive;
      titleEl.textContent = '⚠️ Confirmer la suppression';
      titleEl.style.color = 'var(--color-danger-text, #ef4444)';
    }
  }
  const modeBox = document.getElementById('modal-confirm-delete-mode-box') as HTMLElement | null;
  const trashRadio = document.getElementById('delete-mode-trash') as HTMLInputElement | null;
  const permRadio = document.getElementById('delete-mode-permanent') as HTMLInputElement | null;
  if (modeBox) {
    modeBox.style.display = pendingDeleteAllowTrashChoice ? 'flex' : 'none';
  }
  if (trashRadio) trashRadio.checked = true;
  if (permRadio) permRadio.checked = false;
  syncDeleteModeUI();
  openModal('modal-confirm-delete');
}

export function bindModalManagerEvents(): void {
  if (typeof document === 'undefined' || modalManagerEventsBound) return;
  modalManagerEventsBound = true;

  document.getElementById('delete-mode-trash')?.addEventListener('change', syncDeleteModeUI);
  document.getElementById('delete-mode-permanent')?.addEventListener('change', syncDeleteModeUI);

  document.getElementById('btn-confirm-delete-proceed')?.addEventListener('click', () => {
    if (typeof pendingDeleteCallback === 'function') {
      const action = pendingDeleteCallback;
      const allowChoice = pendingDeleteAllowTrashChoice;
      const checkedRadio = document.querySelector<HTMLInputElement>('input[name="confirm-delete-mode"]:checked');
      const selectedMode: ConfirmDeleteMode = checkedRadio?.value === 'permanent' ? 'permanent' : 'trash';
      pendingDeleteCallback = null;
      pendingDeleteAllowTrashChoice = false;
      closeModal('modal-confirm-delete');
      void action(allowChoice ? selectedMode : 'permanent');
    } else {
      closeModal('modal-confirm-delete');
    }
  });

  const boundStaticCloseButtons = new WeakSet<HTMLElement>();
  document.querySelectorAll<HTMLElement>('[data-close-modal]').forEach((btn) => {
    if (boundStaticCloseButtons.has(btn)) return;
    boundStaticCloseButtons.add(btn);
    btn.addEventListener('click', () => {
      const mId = btn.dataset?.closeModal || btn.getAttribute?.('data-close-modal') || '';
      if (mId) closeModal(mId);
    });
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    const closeBtn = target?.closest?.<HTMLElement>('[data-close-modal]');
    if (closeBtn) {
      if (!boundStaticCloseButtons.has(closeBtn)) {
        const mId = closeBtn.dataset?.closeModal || closeBtn.getAttribute?.('data-close-modal') || '';
        if (mId) closeModal(mId);
      }
      return;
    }
    if (
      target &&
      (target.classList.contains('modal-backdrop') || target.classList.contains('modal-overlay')) &&
      target.getAttribute('data-no-backdrop-close') !== '1' &&
      target.dataset?.allowBackdropClose === '1' &&
      target.id
    ) {
      closeModal(target.id);
    }
  });

  document.querySelectorAll<HTMLElement>('.modal-backdrop, .modal-overlay').forEach((backdrop) => {
    if (backdrop.getAttribute('data-no-backdrop-close') === '1') {
      const blockBackdropClose = (e: Event) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      };
      backdrop.addEventListener('mousedown', blockBackdropClose);
      backdrop.addEventListener('click', blockBackdropClose);
    }
  });

  document.getElementById('modal-display-sizes')?.addEventListener('click', (e) => {
    if (
      e.target === e.currentTarget &&
      (e.currentTarget as HTMLElement).getAttribute('data-no-backdrop-close') !== '1'
    ) {
      closeModal('modal-display-sizes');
    }
  });

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (
      typeof HTMLTextAreaElement !== 'undefined' &&
      target instanceof HTMLTextAreaElement &&
      !target.readOnly &&
      target.closest('.modal-backdrop')
    ) {
      syncAutoExpandTextarea(target);
    }
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => {
      document.querySelectorAll<HTMLElement>('.modal-backdrop.is-open').forEach((m) => {
        syncModalAutoExpandTextareas(m);
      });
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const openModals = Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop.is-open'));
    if (openModals.length === 0) return;
    const sortedModals = openModals
      .map((modalEl, domIndex) => {
        let z = 100;
        if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
          const parsedZ = parseInt(window.getComputedStyle(modalEl).zIndex || '', 10);
          if (Number.isFinite(parsedZ)) z = parsedZ;
        }
        return { modalEl, domIndex, z };
      })
      .sort((a, b) => (a.z !== b.z ? a.z - b.z : a.domIndex - b.domIndex));
    const topModal = sortedModals[sortedModals.length - 1].modalEl;
    const closeBtn = topModal.querySelector('[data-close-modal]');
    if (closeBtn && topModal.id) {
      e.preventDefault();
      closeModal(topModal.id);
    }
  });
}

registerUiCoreCallbacks({
  openModal,
  closeModal,
  openConfirmDeleteModal,
});
