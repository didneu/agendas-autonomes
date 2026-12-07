/**
 * @file src/storage/ioAndSync/jsonIntegrityAndFilenames.ts
 * @description Pôle 3 (Lecture, Écriture Atomique & Synchronisation) — Confinement strict
 * des noms de fichiers JSON et d'archives `.zip` (anti-traversal) et vérification d'intégrité
 * JSON avant/après écriture (`sanitizeAndParseStorageJson`, `serializeVerifiedStorageJson`).
 */

import {
  AGENDA_INDEX_FILENAME,
  SAFE_AGENDA_ID_REGEX,
  StorageEngineError,
  VALID_BACKUP_FILENAME_REGEX,
  VALID_JSON_FILENAME_REGEX,
  VALID_MEDIA_FILENAME_REGEX,
  VALID_OPS_FILENAME_REGEX,
} from '../connection/storageTypesAndSession.ts';

export function normalizeAgendaIdForFile(rawAgendaId: string): string {
  const cleaned = String(rawAgendaId ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);

  if (!cleaned || !SAFE_AGENDA_ID_REGEX.test(cleaned)) {
    throw new StorageEngineError(
      `Identifiant d'agenda invalide : "${rawAgendaId}".`,
      'INVALID_AGENDA_ID'
    );
  }
  return cleaned;
}

export function buildAgendaJsonFilename(agendaId: string): string {
  return `agenda_${normalizeAgendaIdForFile(agendaId)}.json`;
}

export function extractAgendaIdFromFilename(filename: string): string | null {
  const match = /^agenda_([a-zA-Z0-9_-]{1,80})\.json$/.exec(filename.trim());
  return match ? match[1] : null;
}

export function assertValidJsonFilename(rawFilename: string): string {
  const trimmed = String(rawFilename ?? '').trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    !VALID_JSON_FILENAME_REGEX.test(trimmed)
  ) {
    throw new StorageEngineError(
      `Nom de fichier JSON refusé : "${rawFilename}". Seuls index_agendas.json et agenda_[id].json sont autorisés.`,
      'INVALID_JSON_FILENAME'
    );
  }
  return trimmed;
}

export function assertValidBackupFilename(rawFilename: string): string {
  const trimmed = String(rawFilename ?? '').trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    trimmed.startsWith('.') ||
    !VALID_BACKUP_FILENAME_REGEX.test(trimmed)
  ) {
    throw new StorageEngineError(
      `Nom d'archive de sauvegarde refusé : "${rawFilename}".`,
      'INVALID_BACKUP_FILENAME'
    );
  }
  return trimmed;
}

export function assertValidMediaFilename(rawFilename: string): string {
  const trimmed = String(rawFilename ?? '').trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    trimmed.startsWith('.') ||
    !VALID_MEDIA_FILENAME_REGEX.test(trimmed)
  ) {
    throw new StorageEngineError(
      `Nom de fichier média refusé : "${rawFilename}". Seuls les fichiers dédupliqués [sha256].[ext] autorisés sont acceptés.`,
      'INVALID_MEDIA_FILENAME'
    );
  }
  return trimmed.toLowerCase();
}

export function buildAgendaOpsFilename(agendaId: string): string {
  return `agenda_${normalizeAgendaIdForFile(agendaId)}.ops.json`;
}

export function extractAgendaIdFromOpsFilename(filename: string): string | null {
  const match = /^agenda_([a-zA-Z0-9_-]{1,80})\.ops\.json$/.exec(String(filename ?? '').trim());
  return match ? match[1] : null;
}

export function assertValidOpsFilename(rawFilename: string): string {
  const trimmed = String(rawFilename ?? '').trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    trimmed.startsWith('.') ||
    !VALID_OPS_FILENAME_REGEX.test(trimmed)
  ) {
    throw new StorageEngineError(
      `Nom de journal d'opérations refusé : "${rawFilename}". Seul agenda_[id].ops.json est autorisé.`,
      'INVALID_OPS_FILENAME'
    );
  }
  return trimmed;
}

export function buildTimestampedBackupFilename(prefix = 'sauvegarde_agendas', now = new Date()): string {
  const safePrefix =
    String(prefix || 'sauvegarde_agendas')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'sauvegarde_agendas';
  const iso = now.toISOString().replace(/[:.]/g, '-');
  return assertValidBackupFilename(`${safePrefix}_${iso}.zip`);
}

export function extractRevisionAndLastModified(raw: unknown): {
  revision: number;
  lastModified: string;
  lastUpdatedBy: string;
} {
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const revNum = Number(rec.revision);
    const revision = Number.isFinite(revNum) && revNum >= 1 ? Math.trunc(revNum) : 0;
    const lastModified =
      typeof rec.lastModified === 'string' && rec.lastModified.trim()
        ? rec.lastModified.trim()
        : '';
    const lastUpdatedBy =
      typeof rec.lastUpdatedBy === 'string' && rec.lastUpdatedBy.trim()
        ? rec.lastUpdatedBy.trim()
        : '';
    return { revision, lastModified, lastUpdatedBy };
  }
  return { revision: 0, lastModified: '', lastUpdatedBy: '' };
}

// ============================================================================
// EMPREINTE D'INTÉGRITÉ SHA-256 PURE TYPESCRIPT (FIPS 180-4, SYNCHRONE)
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(input: string | Uint8Array): string {
  const msg = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const bitLen = msg.byteLength * 8;
  const totalBytes = Math.ceil((msg.byteLength + 9) / 64) * 64;
  const padded = new Uint8Array(totalBytes);
  padded.set(msg, 0);
  padded[msg.byteLength] = 0x80;

  const view = new DataView(padded.buffer);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  view.setUint32(totalBytes - 8, hiBits, false);
  view.setUint32(totalBytes - 4, loBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalBytes; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15];
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const w2 = w[i - 2];
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const toHex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');
  return (
    toHex8(h0) +
    toHex8(h1) +
    toHex8(h2) +
    toHex8(h3) +
    toHex8(h4) +
    toHex8(h5) +
    toHex8(h6) +
    toHex8(h7)
  );
}

const ROOT_SHA256_EXCLUDED_KEYS = new Set<string>(['payloadSha256', 'payloadSha256For']);

export function serializeCanonicalPayloadForSha256(value: unknown, isRoot = true): string {
  if (value === null || typeof value !== 'object') {
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
      return 'null';
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const parts = value.map((item) =>
      item === undefined || typeof item === 'function' || typeof item === 'symbol'
        ? 'null'
        : serializeCanonicalPayloadForSha256(item, false)
    );
    return `[${parts.join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const pairs: string[] = [];
  for (const key of keys) {
    if (isRoot && ROOT_SHA256_EXCLUDED_KEYS.has(key)) continue;
    const propVal = obj[key];
    if (propVal === undefined || typeof propVal === 'function' || typeof propVal === 'symbol') {
      continue;
    }
    pairs.push(`${JSON.stringify(key)}:${serializeCanonicalPayloadForSha256(propVal, false)}`);
  }
  return `{${pairs.join(',')}}`;
}

export function computeCanonicalPayloadSha256(data: unknown): string {
  return sha256Hex(serializeCanonicalPayloadForSha256(data, true));
}

export function buildPayloadSha256Stamp(data: unknown): string {
  const { revision, lastModified, lastUpdatedBy } = extractRevisionAndLastModified(data);
  return `${revision}|${lastModified}|${lastUpdatedBy}`;
}

export function attachPayloadSha256<T>(
  data: T
): T & { payloadSha256?: string; payloadSha256For?: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return data as T & { payloadSha256?: string; payloadSha256For?: string };
  }
  const digest = computeCanonicalPayloadSha256(data);
  const stamp = buildPayloadSha256Stamp(data);
  return {
    ...(data as Record<string, unknown>),
    payloadSha256: digest,
    payloadSha256For: stamp,
  } as T & { payloadSha256?: string; payloadSha256For?: string };
}

export function verifyPayloadSha256IfPresent(data: unknown, filename: string): void {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return;
  }
  const rec = data as Record<string, unknown>;
  const rawDigest = rec.payloadSha256;
  if (rawDigest === undefined || rawDigest === null || rawDigest === '') {
    return;
  }
  if (typeof rawDigest !== 'string' || !/^[0-9a-f]{64}$/i.test(rawDigest.trim())) {
    throw new StorageEngineError(
      `Empreinte d'intégrité SHA-256 mal formée dans « ${filename} ».`,
      'CORRUPT_JSON_FILE'
    );
  }
  const rawStamp = typeof rec.payloadSha256For === 'string' ? rec.payloadSha256For.trim() : '';
  const currentStamp = buildPayloadSha256Stamp(rec);
  // Rétrocompatibilité multi-versions : si un client antérieur (<= v1.7.2.13) a incrémenté la révision
  // ou l'horodatage sans recalculer `payloadSha256`, on accepte le JSON valide sans faux positif.
  if (rawStamp && rawStamp !== currentStamp) {
    return;
  }
  const expected = rawDigest.trim().toLowerCase();
  const actual = computeCanonicalPayloadSha256(rec);
  if (actual !== expected) {
    throw new StorageEngineError(
      `Contrôle d'intégrité SHA-256 échoué sur « ${filename} » : contenu tronqué ou altéré.`,
      'CORRUPT_JSON_FILE'
    );
  }
}

// ============================================================================
// DÉTECTION DES DOUBLONS DE CONFLITS CLOUD & ARCHIVAGE PKZIP (PROPOSITION 6)
// ============================================================================

export function parseSyncConflictDuplicateFilename(entryName: string): {
  canonicalFile: string;
  agendaId: string | null;
} | null {
  const trimmed = String(entryName ?? '').trim();
  if (
    !trimmed ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    VALID_JSON_FILENAME_REGEX.test(trimmed) ||
    VALID_OPS_FILENAME_REGEX.test(trimmed)
  ) {
    return null;
  }

  // 1. Suffixes entre parenthèses : `agenda_id (1).json`, `agenda_id (conflit...).json`, `agenda_id (Copie...).json`, `index_agendas (1).json`
  const parenMatch =
    /^(index_agendas|agenda_([a-zA-Z0-9_-]{1,80}))\s*\((?:\d+|[^)]*(?:conflit|conflict|copie|copy|conflicted|duplicat)[^)]*)\)\.json$/i.exec(
      trimmed
    );
  if (parenMatch) {
    const rawBase = parenMatch[1];
    const agId = parenMatch[2] ?? null;
    return {
      canonicalFile: agId ? `agenda_${agId}.json` : AGENDA_INDEX_FILENAME,
      agendaId: agId && /^agenda_/i.test(rawBase) ? agId : null,
    };
  }

  // 2. Suffixes avec tiret espacé : `agenda_id - Copy.json`, `agenda_id - Copie (2).json`, `agenda_id - conflit.json`
  const dashCopyMatch =
    /^(index_agendas|agenda_([a-zA-Z0-9_-]{1,80}))\s+-\s*(?:copy|copie|conflit|conflict)(?:\b[^/\\]*)?\.json$/i.exec(
      trimmed
    );
  if (dashCopyMatch) {
    const agId = dashCopyMatch[2] ?? null;
    return {
      canonicalFile: agId ? `agenda_${agId}.json` : AGENDA_INDEX_FILENAME,
      agendaId: agId,
    };
  }

  // 3. Suffixes Syncthing / FolderSync / Nextcloud : `agenda_id.sync-conflict-20261201-103000-XYZ.json`, `agenda_id.conflict-1.json`
  const dotConflictMatch =
    /^(index_agendas|agenda_([a-zA-Z0-9_-]{1,80}))\.(?:sync-conflict|conflict|conflit)[._-][a-zA-Z0-9._-]+\.json$/i.exec(
      trimmed
    );
  if (dotConflictMatch) {
    const agId = dotConflictMatch[2] ?? null;
    return {
      canonicalFile: agId ? `agenda_${agId}.json` : AGENDA_INDEX_FILENAME,
      agendaId: agId,
    };
  }

  return null;
}

const ZIP_CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32ForZip(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.byteLength; i++) {
    crc = ZIP_CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildStoredZipArchive(
  entries: Array<{ name: string; data: string | Uint8Array }>,
  now = new Date()
): Uint8Array {
  const enc = new TextEncoder();
  const year = Math.max(1980, Math.min(2107, now.getFullYear()));
  const dosDate = ((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const safeEntryName = String(entry.name || 'conflict.json')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    const nameBytes = enc.encode(safeEntryName);
    const contentBytes = typeof entry.data === 'string' ? enc.encode(entry.data) : entry.data;
    const crc = crc32ForZip(contentBytes);

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true);      // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, contentBytes.byteLength, true);
    lv.setUint32(22, contentBytes.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true);     // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, contentBytes.byteLength, true);
    cv.setUint32(24, contentBytes.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, contentBytes);
    centralParts.push(centralHeader);
    localOffset += localHeader.byteLength + contentBytes.byteLength;
  }

  let centralSize = 0;
  for (const part of centralParts) {
    centralSize += part.byteLength;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  ev.setUint16(20, 0, true);

  const output = new Uint8Array(localOffset + centralSize + eocd.byteLength);
  let cursor = 0;
  for (const p of localParts) {
    output.set(p, cursor);
    cursor += p.byteLength;
  }
  for (const p of centralParts) {
    output.set(p, cursor);
    cursor += p.byteLength;
  }
  output.set(eocd, cursor);
  return output;
}

/**
 * Nettoie (BOM UTF-8, octets NUL de padding SAF/WebDAV, espaces), analyse un contenu JSON de stockage
 * et vérifie l'empreinte `payloadSha256` lorsqu'elle est présente.
 * - Si le contenu est vide (ex. fichier 0 octet créé par Android SAF / Google Drive ou téléchargement incomplet),
 *   retourne `{ empty: true }` sans jamais lever « Unexpected end of JSON input ».
 * - Si le contenu non vide est tronqué, invalide ou échoue au contrôle `SHA-256`, lève une `StorageEngineError` (`CORRUPT_JSON_FILE`).
 */
export function sanitizeAndParseStorageJson<T = unknown>(
  rawText: string,
  filename: string
): { empty: true } | { empty: false; data: T; cleanedText: string } {
  const cleanedText = String(rawText ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\u0000+/g, '')
    .trim();

  if (cleanedText.length === 0) {
    return { empty: true };
  }

  let data: T;
  try {
    data = JSON.parse(cleanedText) as T;
    if (data === null || typeof data !== 'object') {
      throw new Error('Root JSON is not an object');
    }
  } catch {
    throw new StorageEngineError(
      `Le fichier « ${filename} » est incomplet ou endommagé (synchronisation Cloud en cours ou écriture interrompue). Patientez quelques secondes que Google Drive / votre Cloud termine la synchronisation puis réessayez.`,
      'CORRUPT_JSON_FILE'
    );
  }

  verifyPayloadSha256IfPresent(data, filename);
  return { empty: false, data, cleanedText };
}

export function serializeVerifiedStorageJson(
  data: unknown,
  filename: string,
  pretty = true
): string {
  if (data === null || typeof data !== 'object') {
    throw new StorageEngineError(
      `Écriture annulée : structure JSON invalide pour « ${filename} ».`,
      'INVALID_WRITE_PAYLOAD'
    );
  }
  const withIntegrity = Array.isArray(data) ? data : attachPayloadSha256(data);
  let serialized = '';
  try {
    serialized = pretty ? JSON.stringify(withIntegrity, null, 2) : JSON.stringify(withIntegrity);
  } catch {
    serialized = '';
  }
  if (typeof serialized !== 'string' || serialized.trim().length < 2) {
    throw new StorageEngineError(
      `Écriture annulée : sérialisation JSON vide ou corrompue pour « ${filename} ».`,
      'INVALID_WRITE_PAYLOAD'
    );
  }
  return serialized;
}
