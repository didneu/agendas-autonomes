/**
 * @file googleSheetsSync.ts
 * @description Adaptateur UI autonome raccordant `#modal-google-sheets` à `GoogleSheetsHybridEngine`
 * ( Architecture 100 % autonome — Zéro dépendance externe, Zéro SDK `gapi`/`gis`) :
 * - Sur `http://` ou `https://` : API REST Google Sheets v4 via `fetch()` + popup OAuth2 standard + Client ID mémorisé dans le coffre-fort chiffré.
 * - Sur `file://` : bascule automatique vers l'import/export local `.xlsx` / `.xls` / `.csv` UTF-8 avec BOM.
 */

import { appActivityTracker } from './activityTracker.ts';
import ExcelSync from './excelSync.ts';
import { googleSheetsEngine } from './standaloneCore.ts';
import type { VaultPersistenceMode } from './storageEngine.ts';
import type { LocalSpreadsheetFormat, ReadableGoogleSheetsExportOptions } from './autonomousEngines.ts';
import type { SpreadsheetTargetFieldKey } from './domain/spreadsheetAdvancedEngine.ts';
import {
  ELEMENT_MAPPABLE_FIELDS,
  type AgendaReferenceTables,
  type AgendaElement,
  type Parametres,
  type Personne,
} from './logic.ts';

export interface InspectedGoogleSheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetNames: string[];
  defaultSheet: string;
  headers: string[];
  rows: Record<string, unknown>[];
  rawMatrix?: unknown[][];
  detectedMapping: Record<string, string>;
  importedRefTables?: Partial<AgendaReferenceTables>;
  importedParametres?: Partial<Parametres>;
  source?: 'google_sheets_rest' | 'local_file';
  tabs?: Array<{
    name: string;
    rowCount: number;
    headers: string[];
    rows: Record<string, unknown>[];
    rawMatrix?: unknown[][];
  }>;
}

function emitSheetsStatus(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(
      new CustomEvent('google-sheets-auth-status', {
        detail: GoogleSheetsSync.getAuthStatus(),
      })
    );
  } catch {
    // ignore headless dispatch error
  }
}

export const GoogleSheetsSync = {
  ELEMENT_MAPPABLE_FIELDS,

  isFileProtocol(): boolean {
    return googleSheetsEngine.isLocalFileProtocol();
  },

  getOperatingMode(): 'rest_oauth2' | 'local_file_fallback' {
    return googleSheetsEngine.getOperatingMode();
  },

  isConfigured(): boolean {
    if (this.isFileProtocol()) return true;
    return Boolean(googleSheetsEngine.getClientId());
  },

  isSignedIn(): boolean {
    return googleSheetsEngine.getStatus().hasValidAccessToken;
  },

  getClientId(): string {
    return googleSheetsEngine.getClientId();
  },

  async setClientId(
    clientId: string,
    persistence?: { mode: VaultPersistenceMode; masterPin?: string }
  ): Promise<void> {
    await googleSheetsEngine.setClientId(clientId, persistence);
    emitSheetsStatus();
  },

  getAuthStatus() {
    const st = googleSheetsEngine.getStatus();
    return {
      mode: st.mode,
      isFileProtocol: st.isFileProtocol,
      isConfigured: st.hasClientId,
      clientId: googleSheetsEngine.getClientId(),
      hasAccessToken: st.hasValidAccessToken,
      tokenExpiresAt: st.tokenExpiresAt,
      userEmail: st.hasValidAccessToken ? 'Jeton OAuth2 actif' : '',
      displayName: st.hasValidAccessToken ? 'Google Sheets REST v4' : '',
    };
  },

  prepareAuthModal(): void {
    emitSheetsStatus();
  },

  async signInForSheets(customClientId?: string): Promise<{ email: string; displayName: string } | null> {
    if (this.isFileProtocol()) {
      throw new Error(
        'Protocole file:// détecté : l\'authentification réseau OAuth2 est désactivée. Utilisez l\'import/export local (.xlsx, .xls, .csv UTF-8 BOM) ci-dessous.'
      );
    }
    const cleanId = (customClientId ?? googleSheetsEngine.getClientId()).trim();
    if (!cleanId) {
      throw new Error(
        'Veuillez d\'abord renseigner votre Client ID OAuth2 Google dans le champ dédié ci-dessus.'
      );
    }
    await appActivityTracker.trackPromise('connect', 'Connexion OAuth2 Google Sheets…', () =>
      googleSheetsEngine.authenticateWithOAuthPopup(cleanId)
    );
    emitSheetsStatus();
    return {
      email: 'Google Sheets API v4',
      displayName: 'Session OAuth2 active',
    };
  },

  setManualAccessToken(token: string, expiresInSeconds = 3600): void {
    googleSheetsEngine.setAccessToken(token.trim() || null, expiresInSeconds);
    emitSheetsStatus();
  },

  clearToken(): void {
    googleSheetsEngine.disconnectOAuth();
    emitSheetsStatus();
  },

  getRecentSpreadsheets() {
    return googleSheetsEngine.getRecentSpreadsheets();
  },

  async createSpreadsheet(
    title: string,
    elements?: AgendaElement[],
    refTables?: Partial<AgendaReferenceTables>,
    parametres?: Partial<Parametres>,
    readableOptions?: ReadableGoogleSheetsExportOptions
  ): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string; sheetTitle: string; exportedCount: number }> {
    return appActivityTracker.trackPromise('write', 'Création Google Sheets…', async () => {
      const created = await googleSheetsEngine.createRemoteSpreadsheet(title, undefined, refTables, parametres);
      if (elements && elements.length > 0) {
        const exp = await googleSheetsEngine.exportToRemoteSpreadsheet(
          created.spreadsheetId,
          created.sheetTitle,
          elements,
          created.title,
          refTables,
          parametres,
          readableOptions
        );
        return { ...created, exportedCount: exp.exportedCount };
      }
      return created;
    });
  },

  async inspectSpreadsheet(
    idOrUrl: string,
    requestedSheetTitle?: string,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): Promise<InspectedGoogleSheetResult> {
    return appActivityTracker.trackPromise('read', 'Lecture Google Sheets…', async () => {
      const inspected = await googleSheetsEngine.inspectRemoteSpreadsheet(idOrUrl, requestedSheetTitle, options);
      return {
        spreadsheetId: inspected.spreadsheetId || idOrUrl,
        spreadsheetUrl: inspected.spreadsheetUrl || '',
        title: inspected.sourceName,
        sheetNames: inspected.sheetNames,
        defaultSheet: inspected.defaultSheet,
        headers: inspected.headers,
        rows: inspected.rows,
        rawMatrix: inspected.rawMatrix,
        detectedMapping: inspected.detectedMapping,
        importedRefTables: inspected.importedRefTables,
        ...(inspected.importedParametres ? { importedParametres: inspected.importedParametres } : {}),
        source: inspected.mode === 'rest_oauth2' ? 'google_sheets_rest' : 'local_file',
        tabs: inspected.tabs,
      };
    });
  },

  async exportElementsToSheet(
    idOrUrl: string,
    sheetTitle: string,
    elements: AgendaElement[],
    knownTitle?: string,
    refTables?: Partial<AgendaReferenceTables>,
    parametres?: Partial<Parametres>,
    readableOptions?: ReadableGoogleSheetsExportOptions
  ): Promise<{ spreadsheetId: string; sheetTitle: string; exportedCount: number; spreadsheetUrl: string }> {
    return appActivityTracker.trackPromise('write', 'Écriture vers Google Sheets…', () =>
      googleSheetsEngine.exportToRemoteSpreadsheet(
        idOrUrl,
        sheetTitle,
        elements,
        knownTitle,
        refTables,
        parametres,
        readableOptions
      )
    );
  },

  /**
   * Mode Hybride `file://` (ou export tableur direct sans réseau) :
   * génère et télécharge un fichier `.xlsx`, `.xls` ou `.csv` UTF-8 avec BOM.
   */
  exportLocalSpreadsheet(options: {
    format?: LocalSpreadsheetFormat;
    agendaName: string;
    elements: AgendaElement[];
    refTables?: Partial<AgendaReferenceTables>;
    parametres?: Partial<Parametres>;
    filename?: string;
    triggerDownload?: boolean;
    readableMode?: boolean;
    selectedFields?: readonly SpreadsheetTargetFieldKey[];
    personnes?: readonly Personne[];
  }): { filename: string; bytes: Uint8Array; exportedCount: number; format: LocalSpreadsheetFormat } {
    appActivityTracker.pulseOperation('write', 'Exportation du tableur local…');
    const fmt: LocalSpreadsheetFormat = options.format ?? 'xlsx';
    const realElements = (options.elements || []).filter(
      (t) => t && !t.isVirtualRecurrence && !t.isTrash && t.id_element > 0
    );
    const res = googleSheetsEngine.exportLocalSpreadsheet(options.elements, {
      format: fmt,
      agendaName: options.agendaName,
      filename: options.filename,
      refTables: options.refTables,
      parametres: options.parametres,
      triggerDownload: options.triggerDownload !== false,
      readableMode: options.readableMode,
      selectedFields: options.selectedFields,
      personnes: options.personnes,
    });
    return {
      filename: res.filename,
      bytes: res.bytes,
      exportedCount: realElements.length,
      format: fmt,
    };
  },

  /**
   * Mode Hybride `file://` (ou import tableur direct sans réseau) :
   * inspecte un fichier `.xlsx`, `.xls` ou `.csv` UTF-8 BOM avec détection automatique des colonnes.
   */
  async inspectLocalSpreadsheetFile(
    file: File,
    requestedSheetTitle?: string,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ): Promise<InspectedGoogleSheetResult> {
    return appActivityTracker.trackPromise('read', 'Lecture du tableur local…', async () => {
      const inspected = await googleSheetsEngine.inspectLocalSpreadsheet(file, options);
      const selectedTab =
        requestedSheetTitle && inspected.tabs
          ? inspected.tabs.find((t) => t.name === requestedSheetTitle)
          : undefined;
      return {
        spreadsheetId: `local:${file.name}`,
        spreadsheetUrl: '',
        title: inspected.sourceName,
        sheetNames: inspected.sheetNames,
        defaultSheet: selectedTab ? selectedTab.name : inspected.defaultSheet,
        headers: selectedTab ? selectedTab.headers : inspected.headers,
        rows: selectedTab ? selectedTab.rows : inspected.rows,
        rawMatrix: selectedTab ? selectedTab.rawMatrix : inspected.rawMatrix,
        detectedMapping: inspected.detectedMapping,
        importedRefTables: inspected.importedRefTables,
        ...(inspected.importedParametres ? { importedParametres: inspected.importedParametres } : {}),
        source: 'local_file',
        tabs: inspected.tabs,
      };
    });
  },

  loadSavedMapping() {
    return googleSheetsEngine.loadSavedMapping();
  },
  saveMapping(mapping: Record<string, string>) {
    googleSheetsEngine.saveMapping(mapping);
  },
  downloadMappingConfig(mapping: Record<string, string>, filename = 'mapping_google_sheets_elements.json') {
    return ExcelSync.downloadMappingConfig(mapping, filename);
  },
  parseMappingConfigJson(jsonText: string) {
    return ExcelSync.parseMappingConfigJson(jsonText);
  },
  applyMappingAndIntegrate(
    existingElements: AgendaElement[],
    rows: Record<string, unknown>[],
    mapping: Record<string, string>,
    mode: 'merge' | 'replace',
    existingRefTables?: Partial<AgendaReferenceTables>,
    importedRefTables?: Partial<AgendaReferenceTables>,
    options?: { parametres?: Partial<Parametres> | null; enabledModules?: readonly string[] | null }
  ) {
    return googleSheetsEngine.applyMappingAndIntegrate(
      existingElements,
      rows,
      mapping,
      mode,
      existingRefTables,
      importedRefTables,
      options
    );
  },
};

if (typeof window !== 'undefined') {
  (window as unknown as { GoogleSheetsSync: typeof GoogleSheetsSync }).GoogleSheetsSync = GoogleSheetsSync;
}
export default GoogleSheetsSync;
