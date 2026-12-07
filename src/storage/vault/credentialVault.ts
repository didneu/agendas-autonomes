/**
 * @file src/storage/vault/credentialVault.ts
 * @description Pôle 2 (Coffre-fort Cryptographique) — Chiffrement / déchiffrement des secrets
 * de connexion via Web Crypto API (`crypto.subtle` PBKDF2-SHA256 + AES-GCM 256 bits),
 * gestion des 3 modes de persistance (`none`, `quick`, `pin`), hydratation de secours IndexedDB
 * contre la purge Safari ITP, contrôleur d'auto-verrouillage sur inactivité (`VaultInactivityController`),
 * et export / import validé de clé portable (`mes_agendas_autonomes_vault.key.json`).
 *
 * Aucune dépendance vers le Pôle 3 (`ioAndSync/`) : graphe strictement acyclique.
 */

import {
  assertSafeRemoteAdapterUrls,
  base64ToBytes,
  bytesToBase64,
  getSafeLocalStorage,
  getSafeSessionStorage,
  toExactArrayBuffer,
  type StandaloneIdbStore,
} from '../connection/idbAndConnectionHelpers.ts';
import { defaultComputeWorkerPool } from '../connection/computeWorkerPool.ts';
import {
  DEFAULT_PIN_INACTIVITY_TIMEOUT_MS,
  LS_DEVICE_FALLBACK_SECRET_KEY,
  LS_VAULT_KEY,
  PBKDF2_ITERATIONS_PIN,
  PBKDF2_ITERATIONS_QUICK,
  SS_SESSION_VAULT_KEY,
  STORAGE_SCHEMA_VERSION,
  StorageEngineError,
  VAULT_KEY_FILENAME,
  VaultInvalidPinError,
  type ExportedVaultFileResult,
  type PortableVaultKeyDocument,
  type StorageMode,
  type StorageVaultConfig,
  type StoredVaultEnvelope,
  type VaultPersistenceMode,
  type VaultStateSummary,
} from '../connection/storageTypesAndSession.ts';

// ============================================================================
// COFFRE-FORT D'IDENTIFIANTS CHIFFRÉS (WEB CRYPTO API : PBKDF2 + AES-GCM)
// ============================================================================

export class CredentialVault {
  private readonly idb: StandaloneIdbStore;
  private readonly memoryLsFallback = new Map<string, string>();
  private readonly memorySsFallback = new Map<string, string>();
  private volatileConfig: StorageVaultConfig | null = null;
  private volatileSessionPin: string | null = null;
  private currentPersistenceMode: VaultPersistenceMode = 'none';
  private lastSavedSignature: string | null = null;

  constructor(idb: StandaloneIdbStore) {
    this.idb = idb;
    const envelope = this.readEnvelope();
    if (envelope) {
      this.currentPersistenceMode = envelope.persistenceMode;
      this.removeSessionRaw();
    } else {
      const sessionCfg = this.readSessionConfig();
      if (sessionCfg) {
        this.volatileConfig = sessionCfg;
        this.currentPersistenceMode = 'none';
      }
    }
  }

  hasUnlockedSessionPin(): boolean {
    return Boolean(this.volatileSessionPin && this.volatileSessionPin.length >= 4);
  }

  private buildVaultSignature(
    config: StorageVaultConfig,
    persistenceMode: VaultPersistenceMode,
    effectivePin: string
  ): string {
    const normalized = { ...config };
    delete normalized.updatedAt;
    return JSON.stringify({ cfg: normalized, mode: persistenceMode, pin: effectivePin });
  }

  private static readonly IDB_ENVELOPE_BACKUP_KEY = 'vault_envelope_backup_v1';
  private static readonly IDB_QUICK_SECRET_BACKUP_KEY = 'vault_quick_secret_backup_v1';

  private getVaultRaw(): string | null {
    const ls = getSafeLocalStorage();
    return ls ? ls.getItem(LS_VAULT_KEY) : (this.memoryLsFallback.get(LS_VAULT_KEY) ?? null);
  }

  private setVaultRaw(value: string): void {
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        ls.setItem(LS_VAULT_KEY, value);
      } catch {
        this.memoryLsFallback.set(LS_VAULT_KEY, value);
      }
    } else {
      this.memoryLsFallback.set(LS_VAULT_KEY, value);
    }
    void this.idb.putKeyVal(CredentialVault.IDB_ENVELOPE_BACKUP_KEY, value).catch(() => {});
  }

  private removeVaultRaw(): void {
    this.lastSavedSignature = null;
    const ls = getSafeLocalStorage();
    if (ls) {
      ls.removeItem(LS_VAULT_KEY);
      ls.removeItem(LS_DEVICE_FALLBACK_SECRET_KEY);
    }
    this.memoryLsFallback.delete(LS_VAULT_KEY);
    this.memoryLsFallback.delete(LS_DEVICE_FALLBACK_SECRET_KEY);
    void this.idb.deleteKeyVal(CredentialVault.IDB_ENVELOPE_BACKUP_KEY).catch(() => {});
    void this.idb.deleteKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY).catch(() => {});
  }

  /**
   * Restaure automatiquement l'enveloppe du coffre-fort et la graine locale `quick` depuis IndexedDB
   * si Safari ITP / WebView mobile a purgé `localStorage` entre deux redémarrages.
   */
  async hydrateFromPersistentBackup(): Promise<boolean> {
    if (this.getVaultRaw()) {
      return false;
    }
    const backupEnvelope = await this.idb.getKeyVal(CredentialVault.IDB_ENVELOPE_BACKUP_KEY);
    if (!backupEnvelope) {
      return false;
    }
    const ls = getSafeLocalStorage();
    if (ls) {
      try {
        ls.setItem(LS_VAULT_KEY, backupEnvelope);
      } catch {
        this.memoryLsFallback.set(LS_VAULT_KEY, backupEnvelope);
      }
    } else {
      this.memoryLsFallback.set(LS_VAULT_KEY, backupEnvelope);
    }

    const backupQuickSecret = await this.idb.getKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY);
    if (backupQuickSecret && backupQuickSecret.length >= 32) {
      if (ls) {
        try {
          ls.setItem(LS_DEVICE_FALLBACK_SECRET_KEY, backupQuickSecret);
        } catch {
          this.memoryLsFallback.set(LS_DEVICE_FALLBACK_SECRET_KEY, backupQuickSecret);
        }
      } else {
        this.memoryLsFallback.set(LS_DEVICE_FALLBACK_SECRET_KEY, backupQuickSecret);
      }
    }

    const env = this.readEnvelope();
    if (env) {
      this.currentPersistenceMode = env.persistenceMode;
      this.removeSessionRaw();
      return true;
    }
    return false;
  }

  private getSessionRaw(): string | null {
    const ss = getSafeSessionStorage();
    return ss ? ss.getItem(SS_SESSION_VAULT_KEY) : (this.memorySsFallback.get(SS_SESSION_VAULT_KEY) ?? null);
  }

  private setSessionRaw(value: string): void {
    const ss = getSafeSessionStorage();
    if (ss) {
      try {
        ss.setItem(SS_SESSION_VAULT_KEY, value);
      } catch {
        this.memorySsFallback.set(SS_SESSION_VAULT_KEY, value);
      }
    } else {
      this.memorySsFallback.set(SS_SESSION_VAULT_KEY, value);
    }
  }

  private removeSessionRaw(): void {
    const ss = getSafeSessionStorage();
    if (ss) {
      try {
        ss.removeItem(SS_SESSION_VAULT_KEY);
      } catch {
        // ignore
      }
    }
    this.memorySsFallback.delete(SS_SESSION_VAULT_KEY);
  }

  private readSessionConfig(): StorageVaultConfig | null {
    const raw = this.getSessionRaw();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StorageVaultConfig>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.mode === 'string' &&
        ['fsa', 'browser', 'php', 'webdav', 'cloud'].includes(parsed.mode)
      ) {
        return parsed as StorageVaultConfig;
      }
    } catch {
      // Session illisible
    }
    return null;
  }

  private readEnvelope(): StoredVaultEnvelope | null {
    const raw = this.getVaultRaw();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredVaultEnvelope>;
      if (
        parsed &&
        parsed.version === 1 &&
        (parsed.persistenceMode === 'quick' || parsed.persistenceMode === 'pin') &&
        typeof parsed.saltBase64 === 'string' &&
        typeof parsed.ivBase64 === 'string' &&
        typeof parsed.ciphertextBase64 === 'string' &&
        typeof parsed.iterations === 'number'
      ) {
        return parsed as StoredVaultEnvelope;
      }
    } catch {
      // Coffre-fort illisible
    }
    return null;
  }

  getStoredEnvelopeSnapshot(): StoredVaultEnvelope | null {
    const env = this.readEnvelope();
    return env ? structuredClone(env) : null;
  }

  getStateSummary(): VaultStateSummary {
    const env = this.readEnvelope();
    if (!env) {
      const activeCfg = this.volatileConfig ?? this.readSessionConfig();
      if (activeCfg && !this.volatileConfig) {
        this.volatileConfig = activeCfg;
      }
      return {
        hasStoredVault: false,
        persistenceMode: activeCfg ? 'none' : this.currentPersistenceMode,
        modeHint: activeCfg?.mode ?? null,
        locked: false,
        savedAt: activeCfg?.updatedAt ?? null,
      };
    }
    return {
      hasStoredVault: true,
      persistenceMode: env.persistenceMode,
      modeHint: env.modeHint,
      locked: env.persistenceMode === 'pin' ? this.volatileConfig === null : false,
      savedAt: env.savedAt,
    };
  }

  getUnlockedConfig(): StorageVaultConfig | null {
    if (!this.volatileConfig && !this.readEnvelope()) {
      const sessionCfg = this.readSessionConfig();
      if (sessionCfg) {
        this.volatileConfig = sessionCfg;
      }
    }
    return this.volatileConfig ? structuredClone(this.volatileConfig) : null;
  }

  /**
   * Verrouille immédiatement en mémoire la session active du Mode 3 (`pin`)
   * sans supprimer l'enveloppe chiffrée AES-GCM enregistrée dans `localStorage`.
   */
  lockSession(): boolean {
    const env = this.readEnvelope();
    if (!env || env.persistenceMode !== 'pin') {
      return false;
    }
    this.volatileConfig = null;
    this.volatileSessionPin = null;
    this.lastSavedSignature = null;
    this.currentPersistenceMode = 'pin';
    return true;
  }

  /**
   * Importe une enveloppe chiffrée par Code PIN maître (Mode 3) dans `localStorage`
   * en état verrouillé afin d'exiger la saisie du Code PIN avant activation.
   */
  async importPinEnvelope(envelope: StoredVaultEnvelope): Promise<void> {
    this.volatileConfig = null;
    this.volatileSessionPin = null;
    this.lastSavedSignature = null;
    this.currentPersistenceMode = 'pin';
    this.removeSessionRaw();
    await this.idb.deleteCryptoKey('quick_vault_aes_key_v1');
    await this.idb.deleteKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY);
    const ls = getSafeLocalStorage();
    ls?.removeItem(LS_DEVICE_FALLBACK_SECRET_KEY);
    this.memoryLsFallback.delete(LS_DEVICE_FALLBACK_SECRET_KEY);
    this.setVaultRaw(JSON.stringify(envelope));
  }

  private async deriveAesGcmKeyFromSecret(
    secretPassphrase: string,
    salt: Uint8Array,
    iterations: number
  ): Promise<CryptoKey> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      throw new StorageEngineError(
        'Web Crypto API (crypto.subtle) non disponible dans ce contexte (HTTPS ou localhost requis).',
        'WEB_CRYPTO_UNAVAILABLE'
      );
    }
    const baseKey = await subtle.importKey(
      'raw',
      toExactArrayBuffer(new TextEncoder().encode(secretPassphrase)),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: toExactArrayBuffer(salt),
        iterations,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  private async getOrCreateQuickModeSecret(): Promise<string> {
    const ls = getSafeLocalStorage();
    const existing =
      ls?.getItem(LS_DEVICE_FALLBACK_SECRET_KEY) ??
      this.memoryLsFallback.get(LS_DEVICE_FALLBACK_SECRET_KEY);
    if (existing && existing.length >= 32) {
      void this.idb.putKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY, existing).catch(() => {});
      return existing;
    }
    const idbBackup = await this.idb.getKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY);
    if (idbBackup && idbBackup.length >= 32) {
      if (ls) {
        try {
          ls.setItem(LS_DEVICE_FALLBACK_SECRET_KEY, idbBackup);
        } catch {
          this.memoryLsFallback.set(LS_DEVICE_FALLBACK_SECRET_KEY, idbBackup);
        }
      } else {
        this.memoryLsFallback.set(LS_DEVICE_FALLBACK_SECRET_KEY, idbBackup);
      }
      return idbBackup;
    }
    const randomBytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(randomBytes);
    const generated = bytesToBase64(randomBytes);
    if (ls) {
      try {
        ls.setItem(LS_DEVICE_FALLBACK_SECRET_KEY, generated);
      } catch {
        this.memoryLsFallback.set(LS_DEVICE_FALLBACK_SECRET_KEY, generated);
      }
    } else {
      this.memoryLsFallback.set(LS_DEVICE_FALLBACK_SECRET_KEY, generated);
    }
    await this.idb.putKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY, generated);
    return generated;
  }

  private async getOrCreateQuickModeCryptoKey(
    salt: Uint8Array,
    iterations: number,
    forceRegenerate = false
  ): Promise<CryptoKey> {
    const keyId = 'quick_vault_aes_key_v1';
    if (!forceRegenerate) {
      const cached = await this.idb.getCryptoKey(keyId);
      if (cached) return cached;
    }
    const deviceSecret = await this.getOrCreateQuickModeSecret();
    const derived = await this.deriveAesGcmKeyFromSecret(deviceSecret, salt, iterations);
    await this.idb.putCryptoKey(keyId, derived);
    return derived;
  }

  /**
   * Sauvegarde la configuration de connexion selon l'un des 3 modes choisis par l'utilisateur :
   * - `none`  : Ne pas mémoriser (mémoire vive + sessionStorage uniquement, effacé à la fermeture de l'onglet)
   * - `quick` : Appareil personnel (ouverture immédiate sans PIN via localStorage)
   * - `pin`   : Haute sécurité (chiffré PBKDF2 + AES-GCM + Code PIN maître)
   */
  async saveConfig(
    config: StorageVaultConfig,
    persistenceMode: VaultPersistenceMode,
    masterPin?: string
  ): Promise<void> {
    const cleanConfig: StorageVaultConfig = {
      ...structuredClone(config),
      updatedAt: new Date().toISOString(),
    };
    this.volatileConfig = cleanConfig;
    this.currentPersistenceMode = persistenceMode;

    if (persistenceMode === 'none') {
      this.volatileSessionPin = null;
      this.removeVaultRaw();
      await this.idb.deleteCryptoKey('quick_vault_aes_key_v1');
      this.setSessionRaw(JSON.stringify(cleanConfig));
      return;
    }

    this.removeSessionRaw();

    if (persistenceMode === 'pin') {
      const explicitPin = String(masterPin ?? '').trim();
      const pin = explicitPin.length >= 4 ? explicitPin : (this.volatileSessionPin ?? '');
      if (pin.length < 4) {
        throw new StorageEngineError(
          'Le Code PIN maître doit comporter au moins 4 caractères.',
          'VAULT_PIN_TOO_SHORT'
        );
      }
      this.volatileSessionPin = pin;
      const sig = this.buildVaultSignature(cleanConfig, 'pin', pin);
      if (this.lastSavedSignature === sig && this.readEnvelope()?.persistenceMode === 'pin') {
        return;
      }
      await this.idb.deleteCryptoKey('quick_vault_aes_key_v1');
      await this.idb.deleteKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY);
      const ls = getSafeLocalStorage();
      ls?.removeItem(LS_DEVICE_FALLBACK_SECRET_KEY);
      this.memoryLsFallback.delete(LS_DEVICE_FALLBACK_SECRET_KEY);

      if (!globalThis.crypto?.subtle) {
        throw new StorageEngineError(
          'Web Crypto API (crypto.subtle) non disponible dans ce contexte (HTTPS ou localhost requis).',
          'WEB_CRYPTO_UNAVAILABLE'
        );
      }

      const salt = new Uint8Array(16);
      const iv = new Uint8Array(12);
      globalThis.crypto.getRandomValues(salt);
      globalThis.crypto.getRandomValues(iv);

      const plaintext = new TextEncoder().encode(JSON.stringify(cleanConfig));
      const cipherBytes = await defaultComputeWorkerPool.encryptAesGcmPbkdf2({
        secret: pin,
        salt,
        iv,
        iterations: PBKDF2_ITERATIONS_PIN,
        plaintext,
      });

      const envelope: StoredVaultEnvelope = {
        version: 1,
        persistenceMode: 'pin',
        modeHint: cleanConfig.mode,
        iterations: PBKDF2_ITERATIONS_PIN,
        saltBase64: bytesToBase64(salt),
        ivBase64: bytesToBase64(iv),
        ciphertextBase64: bytesToBase64(cipherBytes),
        savedAt: cleanConfig.updatedAt!,
      };
      this.setVaultRaw(JSON.stringify(envelope));
      this.lastSavedSignature = sig;
      return;
    }

    // Mode 'quick' : Appareil personnel — Ouverture immédiate sans PIN (PBKDF2 + AES-GCM)
    this.volatileSessionPin = null;
    const quickSig = this.buildVaultSignature(cleanConfig, 'quick', '');
    if (this.lastSavedSignature === quickSig && this.readEnvelope()?.persistenceMode === 'quick') {
      return;
    }
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(salt);
    globalThis.crypto.getRandomValues(iv);

    const aesKey = await this.getOrCreateQuickModeCryptoKey(salt, PBKDF2_ITERATIONS_QUICK, true);
    const plaintext = new TextEncoder().encode(JSON.stringify(cleanConfig));
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
      aesKey,
      toExactArrayBuffer(plaintext)
    );

    const envelope: StoredVaultEnvelope = {
      version: 1,
      persistenceMode: 'quick',
      modeHint: cleanConfig.mode,
      iterations: PBKDF2_ITERATIONS_QUICK,
      saltBase64: bytesToBase64(salt),
      ivBase64: bytesToBase64(iv),
      ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuf)),
      savedAt: cleanConfig.updatedAt!,
    };
    this.setVaultRaw(JSON.stringify(envelope));
    this.lastSavedSignature = quickSig;
  }

  /**
   * Déverrouille et déchiffre la configuration stockée dans `localStorage` (ou `sessionStorage` en Mode 1).
   * - En mode `quick`, aucun PIN n'est requis (avec régénération auto si le cache IndexedDB a été purgé).
   * - En mode `pin`, le `masterPin` est requis et vérifié par l'authentification AES-GCM.
   */
  async unlockConfig(masterPin?: string): Promise<StorageVaultConfig | null> {
    const envelope = this.readEnvelope();
    if (!envelope) {
      return this.getUnlockedConfig();
    }

    const salt = base64ToBytes(envelope.saltBase64);
    const iv = base64ToBytes(envelope.ivBase64);
    const ciphertext = base64ToBytes(envelope.ciphertextBase64);

    let candidatePin = '';
    if (envelope.persistenceMode === 'pin') {
      candidatePin = String(masterPin ?? '').trim();
      if (!candidatePin) {
        throw new VaultInvalidPinError('Veuillez saisir votre Code PIN maître pour déverrouiller le coffre-fort.');
      }
      if (!globalThis.crypto?.subtle) {
        throw new StorageEngineError(
          'Web Crypto API (crypto.subtle) non disponible dans ce contexte (HTTPS ou localhost requis).',
          'WEB_CRYPTO_UNAVAILABLE'
        );
      }
    }

    try {
      let decryptedBuf: ArrayBuffer;
      if (envelope.persistenceMode === 'pin') {
        const plainBytes = await defaultComputeWorkerPool.decryptAesGcmPbkdf2({
          secret: candidatePin,
          salt,
          iv,
          iterations: envelope.iterations,
          ciphertext,
        });
        decryptedBuf = toExactArrayBuffer(plainBytes);
      } else {
        const aesKey = await this.getOrCreateQuickModeCryptoKey(salt, envelope.iterations, false);
        try {
          decryptedBuf = await globalThis.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
            aesKey,
            toExactArrayBuffer(ciphertext)
          );
        } catch {
          const freshQuickKey = await this.getOrCreateQuickModeCryptoKey(salt, envelope.iterations, true);
          decryptedBuf = await globalThis.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
            freshQuickKey,
            toExactArrayBuffer(ciphertext)
          );
        }
      }

      const jsonStr = new TextDecoder().decode(decryptedBuf);
      const parsed = JSON.parse(jsonStr) as StorageVaultConfig;
      this.volatileConfig = parsed;
      this.currentPersistenceMode = envelope.persistenceMode;
      this.volatileSessionPin = envelope.persistenceMode === 'pin' ? candidatePin : null;
      this.lastSavedSignature = this.buildVaultSignature(
        parsed,
        envelope.persistenceMode,
        envelope.persistenceMode === 'pin' ? candidatePin : ''
      );

      // Mise à niveau transparente en arrière-plan des anciens coffres 250 000 itérations sur mobile
      if (envelope.persistenceMode === 'pin' && envelope.iterations > PBKDF2_ITERATIONS_PIN) {
        this.lastSavedSignature = null;
        void this.saveConfig(parsed, 'pin', candidatePin).catch(() => {});
      }

      return structuredClone(parsed);
    } catch {
      throw new VaultInvalidPinError(
        envelope.persistenceMode === 'pin'
          ? 'Code PIN maître incorrect.'
          : 'Impossible de déchiffrer la configuration rapide. Utilisez « Réinitialiser le coffre-fort ».'
      );
    }
  }

  /**
   * « Code PIN oublié / Réinitialiser le coffre-fort » :
   * Efface proprement la configuration chiffrée et les clés associées afin de permettre
   * à l'utilisateur de reconfigurer l'accès sans jamais rester bloqué.
   */
  async resetVault(): Promise<void> {
    this.volatileConfig = null;
    this.volatileSessionPin = null;
    this.lastSavedSignature = null;
    this.currentPersistenceMode = 'none';
    this.removeVaultRaw();
    this.removeSessionRaw();
    await this.idb.deleteCryptoKey('quick_vault_aes_key_v1');
    await this.idb.deleteKeyVal(CredentialVault.IDB_ENVELOPE_BACKUP_KEY);
    await this.idb.deleteKeyVal(CredentialVault.IDB_QUICK_SECRET_BACKUP_KEY);
  }
}

// ============================================================================
// CONTRÔLEUR D'INACTIVITÉ DU COFFRE-FORT PIN (AUTO-LOCK 30 MIN PAR DÉFAUT)
// ============================================================================

export class VaultInactivityController {
  private inactivityTimeoutMs: number;
  private inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  private lastActivityHandledAtMs = 0;
  private readonly isPinSessionUnlocked: () => boolean;
  private readonly onAutoLock: () => void;

  constructor(params: {
    initialTimeoutMs?: number;
    isPinSessionUnlocked: () => boolean;
    onAutoLock: () => void;
  }) {
    this.inactivityTimeoutMs =
      typeof params.initialTimeoutMs === 'number' && params.initialTimeoutMs > 0
        ? Math.trunc(params.initialTimeoutMs)
        : DEFAULT_PIN_INACTIVITY_TIMEOUT_MS;
    this.isPinSessionUnlocked = params.isPinSessionUnlocked;
    this.onAutoLock = params.onAutoLock;
  }

  setTimeoutMs(timeoutMs: number): void {
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      this.inactivityTimeoutMs = Math.trunc(timeoutMs);
      if (this.isPinSessionUnlocked()) {
        this.arm();
      }
    }
  }

  getTimeoutMs(): number {
    return this.inactivityTimeoutMs;
  }

  recordUserActivity(force = false): void {
    if (!this.isPinSessionUnlocked()) {
      this.clear();
      return;
    }
    const now = Date.now();
    const throttleMs = Math.min(500, Math.max(5, Math.floor(this.inactivityTimeoutMs / 4)));
    if (!force && this.inactivityTimer !== null && now - this.lastActivityHandledAtMs < throttleMs) {
      return;
    }
    this.lastActivityHandledAtMs = now;
    this.arm();
  }

  arm(): void {
    this.clear();
    if (!this.isPinSessionUnlocked()) return;
    this.lastActivityHandledAtMs = Date.now();
    this.inactivityTimer = setTimeout(() => {
      this.inactivityTimer = null;
      if (this.isPinSessionUnlocked()) {
        this.onAutoLock();
      }
    }, this.inactivityTimeoutMs);
  }

  clear(): void {
    if (this.inactivityTimer !== null) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
  }
}

// ============================================================================
// EXPORT / IMPORT DE CLÉ PORTABLE (.key.json) AVEC VALIDATION STRICTE
// ============================================================================

export async function exportPortableVaultKeyFile(
  vault: CredentialVault,
  options?: { triggerDownload?: boolean }
): Promise<ExportedVaultFileResult> {
  const summary = vault.getStateSummary();
  if (!summary.hasStoredVault || summary.persistenceMode === 'none') {
    throw new StorageEngineError(
      'L\'exportation de clé (.key.json) n\'est pas disponible en Mode 1 (« Ne pas mémoriser »). Sélectionnez d\'abord le Mode 2 (Appareil personnel) ou le Mode 3 (Haute sécurité avec Code PIN) puis cliquez sur « Enregistrer & Activer ».',
      'VAULT_EXPORT_NONE_MODE'
    );
  }

  const exportedAt = new Date().toISOString();
  let doc: PortableVaultKeyDocument;

  if (summary.persistenceMode === 'pin') {
    const envelope = vault.getStoredEnvelopeSnapshot();
    if (!envelope || envelope.persistenceMode !== 'pin') {
      throw new StorageEngineError(
        'Aucune enveloppe chiffrée par Code PIN trouvée à exporter.',
        'VAULT_EXPORT_MISSING_ENVELOPE'
      );
    }
    doc = {
      app: 'Mes Agendas Autonomes',
      schemaVersion: STORAGE_SCHEMA_VERSION,
      keyFormatVersion: 1,
      exportedAt,
      persistenceMode: 'pin',
      modeHint: envelope.modeHint,
      salt: envelope.saltBase64,
      iv: envelope.ivBase64,
      ciphertext: envelope.ciphertextBase64,
      iterations: envelope.iterations,
      encryptedEnvelope: envelope,
    };
  } else {
    let unlockedCfg = vault.getUnlockedConfig();
    if (!unlockedCfg) {
      unlockedCfg = await vault.unlockConfig();
    }
    if (!unlockedCfg) {
      throw new StorageEngineError(
        'Aucune configuration enregistrée à exporter.',
        'VAULT_EXPORT_EMPTY'
      );
    }
    const encodedConfigBase64 = bytesToBase64(
      new TextEncoder().encode(JSON.stringify(unlockedCfg))
    );
    doc = {
      app: 'Mes Agendas Autonomes',
      schemaVersion: STORAGE_SCHEMA_VERSION,
      keyFormatVersion: 1,
      exportedAt,
      persistenceMode: 'quick',
      modeHint: unlockedCfg.mode,
      encodedConfigBase64,
    };
  }

  const jsonContent = JSON.stringify(doc, null, 2);

  if (
    options?.triggerDownload !== false &&
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = VAULT_KEY_FILENAME;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return {
    filename: VAULT_KEY_FILENAME,
    jsonContent,
    persistenceMode: doc.persistenceMode,
    modeHint: doc.modeHint,
    document: doc,
  };
}

async function readInputVaultKeyText(input: File | Blob | string): Promise<string> {
  const MAX_VAULT_KEY_BYTES = 1_048_576;
  if (typeof input === 'string') {
    if (input.length > MAX_VAULT_KEY_BYTES) {
      throw new StorageEngineError(
        'Le fichier de clé (.key.json) dépasse la taille maximale autorisée (1 Mo).',
        'VAULT_IMPORT_TOO_LARGE'
      );
    }
    return input;
  }
  if (typeof (input as Blob).size === 'number' && (input as Blob).size > MAX_VAULT_KEY_BYTES) {
    throw new StorageEngineError(
      'Le fichier de clé (.key.json) dépasse la taille maximale autorisée (1 Mo).',
      'VAULT_IMPORT_TOO_LARGE'
    );
  }
  if (typeof input.text === 'function') {
    try {
      const txt = await input.text();
      if (txt.length > MAX_VAULT_KEY_BYTES) {
        throw new StorageEngineError(
          'Le fichier de clé (.key.json) dépasse la taille maximale autorisée (1 Mo).',
          'VAULT_IMPORT_TOO_LARGE'
        );
      }
      if (txt) return txt;
    } catch (err) {
      if (err instanceof StorageEngineError) throw err;
      // fallback arrayBuffer below
    }
  }
  if (typeof input.arrayBuffer === 'function') {
    try {
      const buf = await input.arrayBuffer();
      if (buf.byteLength > MAX_VAULT_KEY_BYTES) {
        throw new StorageEngineError(
          'Le fichier de clé (.key.json) dépasse la taille maximale autorisée (1 Mo).',
          'VAULT_IMPORT_TOO_LARGE'
        );
      }
      return new TextDecoder('utf-8').decode(buf);
    } catch (err) {
      if (err instanceof StorageEngineError) throw err;
      // fallback FileReader below
    }
  }
  if (typeof FileReader !== 'undefined' && typeof Blob !== 'undefined' && input instanceof Blob) {
    const txt = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsText(input, 'utf-8');
    }).catch(() => '');
    if (txt.length > MAX_VAULT_KEY_BYTES) {
      throw new StorageEngineError(
        'Le fichier de clé (.key.json) dépasse la taille maximale autorisée (1 Mo).',
        'VAULT_IMPORT_TOO_LARGE'
      );
    }
    if (txt) return txt;
  }
  throw new StorageEngineError(
    'Impossible de lire le fichier de clé (.key.json) sélectionné.',
    'VAULT_IMPORT_UNREADABLE'
  );
}

export type ParsedPortableVaultKeyOutcome =
  | {
      persistenceMode: 'pin';
      modeHint: StorageMode;
      envelope: StoredVaultEnvelope;
    }
  | {
      persistenceMode: 'quick';
      modeHint: StorageMode;
      decodedConfig: StorageVaultConfig;
    };

export async function parsePortableVaultKeyFile(
  file: File | Blob | string
): Promise<ParsedPortableVaultKeyOutcome> {
  const rawText = await readInputVaultKeyText(file);
  const cleaned = String(rawText ?? '').replace(/^\uFEFF/, '').replace(/\u0000+/g, '').trim();
  if (!cleaned) {
    throw new StorageEngineError(
      'Le fichier de clé (.key.json) est vide.',
      'VAULT_IMPORT_EMPTY'
    );
  }

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(cleaned) as unknown;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('Not an object');
    }
    parsed = obj as Record<string, unknown>;
  } catch {
    throw new StorageEngineError(
      'Le fichier sélectionné n\'est pas un fichier de clé (.key.json) JSON valide.',
      'VAULT_IMPORT_INVALID_JSON'
    );
  }

  const pMode = parsed.persistenceMode;
  if (pMode !== 'pin' && pMode !== 'quick') {
    throw new StorageEngineError(
      'Format de clé (.key.json) non reconnu : mode de mémorisation absent ou invalide.',
      'VAULT_IMPORT_INVALID_SCHEMA'
    );
  }

  const validModes: StorageMode[] = ['fsa', 'browser', 'php', 'webdav', 'cloud'];
  const isSafeBase64Payload = (s: string, maxChars = 262_144): boolean =>
    Boolean(s && s.length <= maxChars && /^[A-Za-z0-9+/=_-]+$/.test(s));

  if (pMode === 'pin') {
    const rawEnv =
      parsed.encryptedEnvelope && typeof parsed.encryptedEnvelope === 'object'
        ? (parsed.encryptedEnvelope as Record<string, unknown>)
        : parsed;
    const saltBase64 = String(rawEnv.saltBase64 ?? parsed.salt ?? '').trim();
    const ivBase64 = String(rawEnv.ivBase64 ?? parsed.iv ?? '').trim();
    const ciphertextBase64 = String(rawEnv.ciphertextBase64 ?? parsed.ciphertext ?? '').trim();
    const iterationsNum = Number(rawEnv.iterations ?? parsed.iterations ?? PBKDF2_ITERATIONS_PIN);
    const rawHint = String(rawEnv.modeHint ?? parsed.modeHint ?? 'browser') as StorageMode;
    const modeHint: StorageMode = validModes.includes(rawHint) ? rawHint : 'browser';

    if (
      !isSafeBase64Payload(saltBase64, 512) ||
      !isSafeBase64Payload(ivBase64, 512) ||
      !isSafeBase64Payload(ciphertextBase64, 262_144) ||
      !Number.isFinite(iterationsNum) ||
      iterationsNum < 1000 ||
      iterationsNum > 2_000_000
    ) {
      throw new StorageEngineError(
        'Enveloppe chiffrée AES-GCM incomplète, corrompue ou hors bornes de sécurité (PBKDF2) dans le fichier (.key.json).',
        'VAULT_IMPORT_INVALID_ENVELOPE'
      );
    }

    const envelope: StoredVaultEnvelope = {
      version: 1,
      persistenceMode: 'pin',
      modeHint,
      iterations: Math.trunc(iterationsNum),
      saltBase64,
      ivBase64,
      ciphertextBase64,
      savedAt:
        typeof rawEnv.savedAt === 'string' && rawEnv.savedAt.trim()
          ? rawEnv.savedAt.trim()
          : new Date().toISOString(),
    };

    return {
      persistenceMode: 'pin',
      modeHint,
      envelope,
    };
  }

  // Mode 2 ('quick') : décoder la configuration portable et valider ses URL distantes
  const encodedB64 = String(parsed.encodedConfigBase64 ?? '').trim();
  if (!encodedB64 || !isSafeBase64Payload(encodedB64, 262_144)) {
    throw new StorageEngineError(
      'Configuration encodée absente ou invalide dans le fichier (.key.json).',
      'VAULT_IMPORT_MISSING_QUICK_PAYLOAD'
    );
  }

  let decodedCfg: StorageVaultConfig;
  try {
    const jsonStr = new TextDecoder('utf-8').decode(base64ToBytes(encodedB64));
    const cfgObj = JSON.parse(jsonStr) as Partial<StorageVaultConfig>;
    if (!cfgObj || typeof cfgObj !== 'object' || !validModes.includes(cfgObj.mode as StorageMode)) {
      throw new Error('Invalid config mode');
    }
    decodedCfg = cfgObj as StorageVaultConfig;
  } catch {
    throw new StorageEngineError(
      'Impossible de décoder la configuration contenue dans le fichier (.key.json).',
      'VAULT_IMPORT_CORRUPT_QUICK_PAYLOAD'
    );
  }

  assertSafeRemoteAdapterUrls(decodedCfg);
  return {
    persistenceMode: 'quick',
    modeHint: decodedCfg.mode,
    decodedConfig: decodedCfg,
  };
}
