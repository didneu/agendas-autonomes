/**
 * @file src/storage/connection/computeWorkerPool.ts
 * @description Proposition 10 — Pool de calcul autonome hors du fil d'affichage (`Web Worker` interne `Blob` URL) :
 * - Création et extraction d'archives `.zip` conformes PKZIP v2.0 (`DeflateRaw` / `Store` + `CRC32` + anti-Zip-Slip + budgets anti-bombe ZIP).
 * - Empreintes binaires `SHA-256` hors du fil principal pour les médias volumineux.
 * - Dérivation `PBKDF2-SHA256` et chiffrement/déchiffrement `AES-GCM 256 bits` du coffre-fort Mode PIN.
 * - Zéro fichier `.js` externe, zéro CDN (100 % compatible avec le fichier `.html` autonome hors-ligne),
 *   arrêt automatique du Worker après inactivité ou mise en sommeil, et repli transparent sur le fil courant
 *   si `Worker` ou les URL `blob:` ne sont pas disponibles.
 */

import { toExactArrayBuffer } from './idbAndConnectionHelpers.ts';

export const WORKER_IDLE_TERMINATE_MS = 30_000;
export const WORKER_TASK_TIMEOUT_MS = 45_000;

export const WORKER_MAX_ZIP_ARCHIVE_BYTES = 128 * 1024 * 1024;
export const WORKER_MAX_ZIP_ENTRIES = 2500;
export const WORKER_MAX_ZIP_SINGLE_ENTRY_BYTES = 64 * 1024 * 1024;
export const WORKER_MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 160 * 1024 * 1024;

export interface WorkerZipSerializedInputEntry {
  name: string;
  bytes: Uint8Array;
  lastModifiedMs?: number;
  forceStore?: boolean;
}

export interface WorkerZipExtractedRawEntry {
  name: string;
  bytes: Uint8Array;
  size: number;
  compressedSize: number;
  crc32: number;
  method: number;
  lastModifiedMs: number;
}

export type ComputeWorkerRequestPayload =
  | {
      op: 'createZip';
      entries: Array<{
        name: string;
        buffer: ArrayBuffer;
        lastModifiedMs: number;
        forceStore: boolean;
      }>;
    }
  | {
      op: 'extractZip';
      zipBuffer: ArrayBuffer;
    }
  | {
      op: 'sha256Hex';
      buffer: ArrayBuffer;
    }
  | {
      op: 'encryptAesGcmPbkdf2';
      secret: string;
      saltBuffer: ArrayBuffer;
      ivBuffer: ArrayBuffer;
      iterations: number;
      plaintextBuffer: ArrayBuffer;
    }
  | {
      op: 'decryptAesGcmPbkdf2';
      secret: string;
      saltBuffer: ArrayBuffer;
      ivBuffer: ArrayBuffer;
      iterations: number;
      ciphertextBuffer: ArrayBuffer;
    };

export type ComputeWorkerResponsePayload =
  | { op: 'createZip'; archiveBuffer: ArrayBuffer }
  | {
      op: 'extractZip';
      entries: Array<{
        name: string;
        buffer: ArrayBuffer;
        size: number;
        compressedSize: number;
        crc32: number;
        method: number;
        lastModifiedMs: number;
      }>;
    }
  | { op: 'sha256Hex'; hex: string }
  | { op: 'encryptAesGcmPbkdf2'; cipherBuffer: ArrayBuffer }
  | { op: 'decryptAesGcmPbkdf2'; plainBuffer: ArrayBuffer };

export interface ComputeWorkerEnvelopeRequest {
  id: number;
  payload: ComputeWorkerRequestPayload;
}

export interface ComputeWorkerEnvelopeResponse {
  id: number;
  ok: boolean;
  result?: ComputeWorkerResponsePayload;
  error?: string;
  errorCode?: string;
}

export interface WorkerLikeInstance {
  onmessage: ((ev: { data: ComputeWorkerEnvelopeResponse }) => void) | null;
  onerror: ((ev: { message?: string }) => void) | null;
  postMessage(message: ComputeWorkerEnvelopeRequest, transfer?: Transferable[]): void;
  terminate(): void;
}

// ============================================================================
// IMPLÉMENTATION PARTAGÉE (REPLI LOCAL & RÉFÉRENCE STRICTE DU WORKER)
// ============================================================================

const ZIP_LOCAL_FILE_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIR_SIG = 0x06054b50;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_METHOD_STORE = 0;
const ZIP_METHOD_DEFLATE = 8;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32Fast(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeZipPathStrict(rawPath: string): string {
  const rawStr = String(rawPath ?? '');
  if (!rawStr || /[\x00-\x1f\x7f]/.test(rawStr)) {
    throw new Error(`Chemin d'entrée ZIP invalide : "${rawPath}".`);
  }
  const trimmedRaw = rawStr.trim();
  if (
    trimmedRaw.startsWith('/') ||
    trimmedRaw.startsWith('\\') ||
    /^[a-zA-Z]:/.test(trimmedRaw)
  ) {
    throw new Error(`Chemin ZIP absolu non sécurisé refusé (Zip Slip) : "${rawPath}".`);
  }
  const normalized = trimmedRaw.replace(/\\/g, '/');
  const rawSegments = normalized.split('/');
  if (rawSegments.some((s) => s === '.' || s === '..')) {
    throw new Error(`Chemin ZIP non sécurisé refusé (Zip Slip) : "${rawPath}".`);
  }
  const segments = rawSegments.filter(Boolean);
  if (segments.length === 0 || segments.length > 32) {
    throw new Error(`Chemin d'entrée ZIP invalide : "${rawPath}".`);
  }
  return segments.join('/');
}

function msToDosDateTime(ms: number): { dosTime: number; dosDate: number } {
  const date = new Date(Number.isFinite(ms) ? ms : Date.now());
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function dosDateTimeToMs(dosDate: number, dosTime: number): number {
  const year = ((dosDate >>> 9) & 0x7f) + 1980;
  const month = Math.max(1, (dosDate >>> 5) & 0x0f) - 1;
  const day = Math.max(1, dosDate & 0x1f);
  const hours = (dosTime >>> 11) & 0x1f;
  const minutes = (dosTime >>> 5) & 0x3f;
  const seconds = (dosTime & 0x1f) * 2;
  return new Date(year, month, day, hours, minutes, seconds).getTime();
}

async function readStreamBytesBounded(
  stream: ReadableStream<Uint8Array>,
  maxBytes?: number
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (maxBytes !== undefined && total > maxBytes) {
          void reader.cancel().catch(() => {});
          throw new Error(
            'Archive ZIP rejetée : taille décompressée excessive (protection anti-bombe ZIP).'
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function deflateRawIfBeneficial(uncompressed: Uint8Array): Promise<Uint8Array | null> {
  if (uncompressed.byteLength < 64 || typeof CompressionStream !== 'function') {
    return null;
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    const readPromise = readStreamBytesBounded(cs.readable);
    await writer.write(toExactArrayBuffer(uncompressed) as unknown as Uint8Array<ArrayBuffer>);
    await writer.close();
    const compressed = await readPromise;
    return compressed.byteLength < uncompressed.byteLength ? compressed : null;
  } catch {
    return null;
  }
}

async function inflateRawBounded(
  compressed: Uint8Array,
  maxBytes: number
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new Error(
      'DecompressionStream("deflate-raw") indisponible dans cet environnement pour extraire une entrée compressée.'
    );
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  let aborted = false;
  const readPromise = readStreamBytesBounded(ds.readable, maxBytes);
  void (async () => {
    try {
      const CHUNK_SIZE = 4096;
      for (let off = 0; off < compressed.byteLength && !aborted; off += CHUNK_SIZE) {
        const slice = compressed.subarray(off, Math.min(off + CHUNK_SIZE, compressed.byteLength));
        await writer.write(new Uint8Array(toExactArrayBuffer(slice)));
      }
      if (!aborted) {
        await writer.close();
      }
    } catch {
      // Annulation déclenchée par dépassement du budget anti-bombe ZIP
    } finally {
      try {
        writer.releaseLock();
      } catch {
        // ignore
      }
    }
  })();
  try {
    return await readPromise;
  } catch (err) {
    aborted = true;
    void writer.abort(err).catch(() => {});
    throw err;
  }
}

const SHA256_K_FALLBACK = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256PureFallbackHex(bytes: Uint8Array): string {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLenHi = Math.floor(bytes.byteLength / 0x20000000);
  const bitLenLo = (bytes.byteLength << 3) >>> 0;
  const paddedLen = (((bytes.byteLength + 9 + 63) >> 6) << 6);
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.byteLength] = 0x80;
  const pv = new DataView(padded.buffer);
  pv.setUint32(paddedLen - 8, bitLenHi, false);
  pv.setUint32(paddedLen - 4, bitLenLo, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = pv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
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
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K_FALLBACK[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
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

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => (word >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

async function computeSha256HexAsync(buffer: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === 'function') {
    try {
      const digest = await subtle.digest('SHA-256', buffer);
      const arr = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < arr.length; i++) {
        hex += arr[i].toString(16).padStart(2, '0');
      }
      return hex;
    } catch {
      // Repli déterministe FIPS 180-4
    }
  }
  return sha256PureFallbackHex(new Uint8Array(buffer));
}

function assertSafePbkdf2Iterations(iterations: number): number {
  const clean = Math.trunc(Number(iterations));
  if (!Number.isFinite(clean) || clean < 1000 || clean > 2_000_000) {
    throw new Error('Paramètre PBKDF2 hors bornes de sécurité.');
  }
  return clean;
}

async function deriveAesKeyInProcess(
  secret: string,
  saltBuffer: ArrayBuffer,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    const err = new Error(
      'Web Crypto API (crypto.subtle) non disponible dans ce contexte (HTTPS ou localhost requis).'
    ) as Error & { code?: string };
    err.code = 'WEB_CRYPTO_UNAVAILABLE';
    throw err;
  }
  const cleanIterations = assertSafePbkdf2Iterations(iterations);
  const secretBytes = new TextEncoder().encode(secret);
  try {
    const baseKey = await subtle.importKey(
      'raw',
      toExactArrayBuffer(secretBytes),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return await subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBuffer,
        iterations: cleanIterations,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage]
    );
  } finally {
    secretBytes.fill(0);
  }
}

export async function executeWorkerTaskInProcess(
  payload: ComputeWorkerRequestPayload
): Promise<ComputeWorkerResponsePayload> {
  if (payload.op === 'sha256Hex') {
    const hex = await computeSha256HexAsync(payload.buffer);
    return { op: 'sha256Hex', hex };
  }

  if (payload.op === 'encryptAesGcmPbkdf2') {
    const key = await deriveAesKeyInProcess(
      payload.secret,
      payload.saltBuffer,
      payload.iterations,
      'encrypt'
    );
    const cipherBuffer = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: payload.ivBuffer },
      key,
      payload.plaintextBuffer
    );
    return { op: 'encryptAesGcmPbkdf2', cipherBuffer };
  }

  if (payload.op === 'decryptAesGcmPbkdf2') {
    const key = await deriveAesKeyInProcess(
      payload.secret,
      payload.saltBuffer,
      payload.iterations,
      'decrypt'
    );
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: payload.ivBuffer },
      key,
      payload.ciphertextBuffer
    );
    return { op: 'decryptAesGcmPbkdf2', plainBuffer };
  }

  if (payload.op === 'createZip') {
    const encoder = new TextEncoder();
    const localParts: Uint8Array[] = [];
    const centralParts: Uint8Array[] = [];
    let currentOffset = 0;

    for (const item of payload.entries) {
      const safeName = sanitizeZipPathStrict(item.name);
      const nameBytes = encoder.encode(safeName);
      const rawBytes = new Uint8Array(item.buffer);
      const crc = computeCrc32Fast(rawBytes);
      const deflated = item.forceStore ? null : await deflateRawIfBeneficial(rawBytes);
      const method = deflated ? ZIP_METHOD_DEFLATE : ZIP_METHOD_STORE;
      const storedPayload = deflated ?? rawBytes;
      const { dosTime, dosDate } = msToDosDateTime(item.lastModifiedMs);

      const localHeader = new Uint8Array(30 + nameBytes.byteLength);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, ZIP_LOCAL_FILE_HEADER_SIG, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, ZIP_UTF8_FLAG, true);
      lv.setUint16(8, method, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, storedPayload.byteLength, true);
      lv.setUint32(22, rawBytes.byteLength, true);
      lv.setUint16(26, nameBytes.byteLength, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, ZIP_CENTRAL_DIR_HEADER_SIG, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, ZIP_UTF8_FLAG, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, storedPayload.byteLength, true);
      cv.setUint32(24, rawBytes.byteLength, true);
      cv.setUint16(28, nameBytes.byteLength, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, currentOffset, true);
      centralHeader.set(nameBytes, 46);

      localParts.push(localHeader, storedPayload);
      centralParts.push(centralHeader);
      currentOffset += localHeader.byteLength + storedPayload.byteLength;
    }

    const centralDirOffset = currentOffset;
    let centralDirSize = 0;
    for (const part of centralParts) {
      centralDirSize += part.byteLength;
    }

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, ZIP_END_OF_CENTRAL_DIR_SIG, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, payload.entries.length, true);
    ev.setUint16(10, payload.entries.length, true);
    ev.setUint32(12, centralDirSize, true);
    ev.setUint32(16, centralDirOffset, true);
    ev.setUint16(20, 0, true);

    const totalSize = currentOffset + centralDirSize + eocd.byteLength;
    const archive = new Uint8Array(totalSize);
    let pos = 0;
    for (const part of localParts) {
      archive.set(part, pos);
      pos += part.byteLength;
    }
    for (const part of centralParts) {
      archive.set(part, pos);
      pos += part.byteLength;
    }
    archive.set(eocd, pos);
    return { op: 'createZip', archiveBuffer: archive.buffer };
  }

  // payload.op === 'extractZip'
  const zipBytes = new Uint8Array(payload.zipBuffer);
  if (!zipBytes || zipBytes.byteLength < 22) {
    throw new Error('Archive ZIP vide ou tronquée.');
  }
  if (zipBytes.byteLength > WORKER_MAX_ZIP_ARCHIVE_BYTES) {
    throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
  }

  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let eocdOffset = -1;
  const minSearchOffset = Math.max(0, zipBytes.byteLength - 65557);
  for (let i = zipBytes.byteLength - 22; i >= minSearchOffset; i--) {
    if (view.getUint32(i, true) === ZIP_END_OF_CENTRAL_DIR_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Signature de fin de répertoire central ZIP (EOCD) introuvable.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  if (totalEntries > WORKER_MAX_ZIP_ENTRIES) {
    throw new Error(
      `Archive ZIP rejetée : trop d'entrées (${totalEntries} > ${WORKER_MAX_ZIP_ENTRIES}).`
    );
  }
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  if (centralDirOffset + centralDirSize > zipBytes.byteLength) {
    throw new Error('Répertoire central ZIP hors limites.');
  }

  const decoder = new TextDecoder('utf-8');
  const extractedEntries: Array<{
    name: string;
    buffer: ArrayBuffer;
    size: number;
    compressedSize: number;
    crc32: number;
    method: number;
    lastModifiedMs: number;
  }> = [];
  const seenNames = new Map<string, number>();
  let cursor = centralDirOffset;
  let cumulativeUncompressedBytes = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > zipBytes.byteLength) {
      throw new Error('En-tête central ZIP tronqué.');
    }
    const sig = view.getUint32(cursor, true);
    if (sig !== ZIP_CENTRAL_DIR_HEADER_SIG) {
      throw new Error("Signature d'entrée du répertoire central ZIP invalide.");
    }

    const method = view.getUint16(cursor + 10, true);
    const dosTime = view.getUint16(cursor + 12, true);
    const dosDate = view.getUint16(cursor + 14, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const externalAttrs = view.getUint32(cursor + 38, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const rawNameBytes = zipBytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const rawName = decoder.decode(rawNameBytes);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/') || ((externalAttrs & 0x10) !== 0 && uncompressedSize === 0)) {
      continue;
    }

    const safeName = sanitizeZipPathStrict(rawName);
    if (uncompressedSize > WORKER_MAX_ZIP_SINGLE_ENTRY_BYTES) {
      throw new Error(
        `Archive ZIP rejetée : entrée "${safeName}" trop volumineuse (protection anti-bombe ZIP).`
      );
    }
    const remainingBudget = WORKER_MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES - cumulativeUncompressedBytes;
    if (uncompressedSize > remainingBudget) {
      throw new Error(
        'Archive ZIP rejetée : taille totale décompressée excessive (protection anti-bombe ZIP).'
      );
    }
    if (localHeaderOffset + 30 > zipBytes.byteLength) {
      throw new Error(`En-tête local ZIP hors limites pour "${safeName}".`);
    }
    if (view.getUint32(localHeaderOffset, true) !== ZIP_LOCAL_FILE_HEADER_SIG) {
      throw new Error(`Signature d'en-tête local ZIP invalide pour "${safeName}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBytes.byteLength) {
      throw new Error(`Données compressées tronquées pour "${safeName}".`);
    }

    const rawCompressedSlice = zipBytes.subarray(dataStart, dataEnd);
    const maxStreamBytes = Math.min(WORKER_MAX_ZIP_SINGLE_ENTRY_BYTES, remainingBudget);
    let plainBytes: Uint8Array;
    if (method === ZIP_METHOD_STORE) {
      if (rawCompressedSlice.byteLength > maxStreamBytes) {
        throw new Error(
          'Archive ZIP rejetée : taille décompressée excessive (protection anti-bombe ZIP).'
        );
      }
      plainBytes = rawCompressedSlice.slice();
    } else if (method === ZIP_METHOD_DEFLATE) {
      plainBytes = await inflateRawBounded(rawCompressedSlice, maxStreamBytes);
    } else {
      throw new Error(
        `Méthode de compression ZIP non prise en charge (${method}) pour "${safeName}".`
      );
    }

    if (plainBytes.byteLength !== uncompressedSize) {
      throw new Error(
        `Taille décompressée incohérente pour "${safeName}" (${plainBytes.byteLength} vs ${uncompressedSize}).`
      );
    }
    cumulativeUncompressedBytes += plainBytes.byteLength;
    const actualCrc = computeCrc32Fast(plainBytes);
    if (actualCrc !== expectedCrc) {
      throw new Error(`Contrôle d'intégrité CRC32 échoué pour "${safeName}".`);
    }

    const entryRecord = {
      name: safeName,
      buffer: toExactArrayBuffer(plainBytes),
      size: uncompressedSize,
      compressedSize,
      crc32: actualCrc,
      method,
      lastModifiedMs: dosDateTimeToMs(dosDate, dosTime),
    };
    const prevIdx = seenNames.get(safeName);
    if (prevIdx !== undefined) {
      extractedEntries[prevIdx] = entryRecord;
    } else {
      seenNames.set(safeName, extractedEntries.length);
      extractedEntries.push(entryRecord);
    }
  }

  return { op: 'extractZip', entries: extractedEntries };
}

// ============================================================================
// CODE SOURCE STATIQUE AUTONOME DU WEB WORKER INTERNE (BLOB JS, ZÉRO RÉSEAU)
// ============================================================================

export const AUTONOMOUS_COMPUTE_WORKER_SOURCE = `
(function(workerScope) {
  'use strict';
  var ZIP_LOCAL_SIG = 0x04034b50;
  var ZIP_CENTRAL_SIG = 0x02014b50;
  var ZIP_EOCD_SIG = 0x06054b50;
  var ZIP_UTF8_FLAG = 0x0800;
  var ZIP_STORE = 0;
  var ZIP_DEFLATE = 8;
  var MAX_ARCHIVE = ${WORKER_MAX_ZIP_ARCHIVE_BYTES};
  var MAX_ENTRIES = ${WORKER_MAX_ZIP_ENTRIES};
  var MAX_SINGLE = ${WORKER_MAX_ZIP_SINGLE_ENTRY_BYTES};
  var MAX_TOTAL = ${WORKER_MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES};

  var CRC_TABLE = (function() {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toExactBuf(u8) {
    if (u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength) return u8.buffer;
    return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  }

  function sanitizePath(rawPath) {
    var rawStr = String(rawPath == null ? '' : rawPath);
    if (!rawStr || /[\\x00-\\x1f\\x7f]/.test(rawStr)) {
      throw new Error('Chemin d\\'entrée ZIP invalide : "' + rawPath + '".');
    }
    var trimmed = rawStr.trim();
    if (trimmed.indexOf('/') === 0 || trimmed.indexOf('\\\\') === 0 || /^[a-zA-Z]:/.test(trimmed)) {
      throw new Error('Chemin ZIP absolu non sécurisé refusé (Zip Slip) : "' + rawPath + '".');
    }
    var norm = trimmed.replace(/\\\\/g, '/');
    var rawSegs = norm.split('/');
    for (var i = 0; i < rawSegs.length; i++) {
      if (rawSegs[i] === '.' || rawSegs[i] === '..') {
        throw new Error('Chemin ZIP non sécurisé refusé (Zip Slip) : "' + rawPath + '".');
      }
    }
    var segs = rawSegs.filter(Boolean);
    if (segs.length === 0 || segs.length > 32) {
      throw new Error('Chemin d\\'entrée ZIP invalide : "' + rawPath + '".');
    }
    return segs.join('/');
  }

  function msToDos(ms) {
    var d = new Date(Number.isFinite(ms) ? ms : Date.now());
    var y = Math.max(1980, Math.min(2107, d.getFullYear()));
    var mo = d.getMonth() + 1;
    var day = d.getDate();
    var hr = d.getHours();
    var mn = d.getMinutes();
    var sc = Math.floor(d.getSeconds() / 2);
    return {
      dosTime: ((hr & 0x1f) << 11) | ((mn & 0x3f) << 5) | (sc & 0x1f),
      dosDate: (((y - 1980) & 0x7f) << 9) | ((mo & 0x0f) << 5) | (day & 0x1f)
    };
  }

  function dosToMs(dosDate, dosTime) {
    var y = ((dosDate >>> 9) & 0x7f) + 1980;
    var mo = Math.max(1, (dosDate >>> 5) & 0x0f) - 1;
    var day = Math.max(1, dosDate & 0x1f);
    var hr = (dosTime >>> 11) & 0x1f;
    var mn = (dosTime >>> 5) & 0x3f;
    var sc = (dosTime & 0x1f) * 2;
    return new Date(y, mo, day, hr, mn, sc).getTime();
  }

  async function readStream(stream, maxBytes) {
    var reader = stream.getReader();
    var chunks = [];
    var total = 0;
    try {
      while (true) {
        var step = await reader.read();
        if (step.done) break;
        var val = step.value;
        if (val && val.byteLength > 0) {
          total += val.byteLength;
          if (maxBytes !== undefined && total > maxBytes) {
            try { reader.cancel(); } catch (_) {}
            throw new Error('Archive ZIP rejetée : taille décompressée excessive (protection anti-bombe ZIP).');
          }
          chunks.push(val);
        }
      }
    } finally {
      try { reader.releaseLock(); } catch (_) {}
    }
    var out = new Uint8Array(total);
    var off = 0;
    for (var i = 0; i < chunks.length; i++) {
      out.set(chunks[i], off);
      off += chunks[i].byteLength;
    }
    return out;
  }

  async function deflateRaw(uncompressed) {
    if (uncompressed.byteLength < 64 || typeof CompressionStream !== 'function') return null;
    try {
      var cs = new CompressionStream('deflate-raw');
      var writer = cs.writable.getWriter();
      var rp = readStream(cs.readable);
      await writer.write(new Uint8Array(toExactBuf(uncompressed)));
      await writer.close();
      var comp = await rp;
      return comp.byteLength < uncompressed.byteLength ? comp : null;
    } catch (_) {
      return null;
    }
  }

  async function inflateRaw(compressed, maxBytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('DecompressionStream("deflate-raw") indisponible dans cet environnement pour extraire une entrée compressée.');
    }
    var ds = new DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    var aborted = false;
    var rp = readStream(ds.readable, maxBytes);
    (async function() {
      try {
        var CHUNK = 4096;
        for (var off = 0; off < compressed.byteLength && !aborted; off += CHUNK) {
          var slice = compressed.subarray(off, Math.min(off + CHUNK, compressed.byteLength));
          await writer.write(new Uint8Array(toExactBuf(slice)));
        }
        if (!aborted) await writer.close();
      } catch (_) {
      } finally {
        try { writer.releaseLock(); } catch (_) {}
      }
    })();
    try {
      return await rp;
    } catch (err) {
      aborted = true;
      try { writer.abort(err); } catch (_) {}
      throw err;
    }
  }

  async function sha256HexFromBuf(buf) {
    var subtle = workerScope.crypto && workerScope.crypto.subtle;
    if (!subtle || typeof subtle.digest !== 'function') {
      throw new Error('crypto.subtle.digest indisponible dans le Worker.');
    }
    var digest = await subtle.digest('SHA-256', buf);
    var arr = new Uint8Array(digest);
    var hex = '';
    for (var i = 0; i < arr.length; i++) {
      hex += arr[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  async function deriveAesKey(secret, saltBuf, iterations, usage) {
    var subtle = workerScope.crypto && workerScope.crypto.subtle;
    if (!subtle) {
      var e = new Error('Web Crypto API (crypto.subtle) non disponible dans ce contexte (HTTPS ou localhost requis).');
      e.code = 'WEB_CRYPTO_UNAVAILABLE';
      throw e;
    }
    var iter = Math.trunc(Number(iterations));
    if (!Number.isFinite(iter) || iter < 1000 || iter > 2000000) {
      throw new Error('Paramètre PBKDF2 hors bornes de sécurité.');
    }
    var secretBytes = new TextEncoder().encode(String(secret));
    try {
      var baseKey = await subtle.importKey('raw', toExactBuf(secretBytes), 'PBKDF2', false, ['deriveKey']);
      return await subtle.deriveKey(
        { name: 'PBKDF2', salt: saltBuf, iterations: iter, hash: 'SHA-256' },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        [usage]
      );
    } finally {
      secretBytes.fill(0);
    }
  }

  async function handlePayload(p) {
    var transfers = [];
    if (p.op === 'sha256Hex') {
      var hex = await sha256HexFromBuf(p.buffer);
      return { result: { op: 'sha256Hex', hex: hex }, transfers: transfers };
    }
    if (p.op === 'encryptAesGcmPbkdf2') {
      var encKey = await deriveAesKey(p.secret, p.saltBuffer, p.iterations, 'encrypt');
      var cBuf = await workerScope.crypto.subtle.encrypt({ name: 'AES-GCM', iv: p.ivBuffer }, encKey, p.plaintextBuffer);
      transfers.push(cBuf);
      return { result: { op: 'encryptAesGcmPbkdf2', cipherBuffer: cBuf }, transfers: transfers };
    }
    if (p.op === 'decryptAesGcmPbkdf2') {
      var decKey = await deriveAesKey(p.secret, p.saltBuffer, p.iterations, 'decrypt');
      var pBuf = await workerScope.crypto.subtle.decrypt({ name: 'AES-GCM', iv: p.ivBuffer }, decKey, p.ciphertextBuffer);
      transfers.push(pBuf);
      return { result: { op: 'decryptAesGcmPbkdf2', plainBuffer: pBuf }, transfers: transfers };
    }
    if (p.op === 'createZip') {
      var enc = new TextEncoder();
      var localParts = [];
      var centralParts = [];
      var curOff = 0;
      for (var i = 0; i < p.entries.length; i++) {
        var it = p.entries[i];
        var sName = sanitizePath(it.name);
        var nBytes = enc.encode(sName);
        var rBytes = new Uint8Array(it.buffer);
        var cVal = crc32(rBytes);
        var def = it.forceStore ? null : await deflateRaw(rBytes);
        var meth = def ? ZIP_DEFLATE : ZIP_STORE;
        var stored = def || rBytes;
        var dt = msToDos(it.lastModifiedMs);

        var lh = new Uint8Array(30 + nBytes.byteLength);
        var lv = new DataView(lh.buffer);
        lv.setUint32(0, ZIP_LOCAL_SIG, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, ZIP_UTF8_FLAG, true);
        lv.setUint16(8, meth, true);
        lv.setUint16(10, dt.dosTime, true);
        lv.setUint16(12, dt.dosDate, true);
        lv.setUint32(14, cVal, true);
        lv.setUint32(18, stored.byteLength, true);
        lv.setUint32(22, rBytes.byteLength, true);
        lv.setUint16(26, nBytes.byteLength, true);
        lv.setUint16(28, 0, true);
        lh.set(nBytes, 30);

        var ch = new Uint8Array(46 + nBytes.byteLength);
        var cv = new DataView(ch.buffer);
        cv.setUint32(0, ZIP_CENTRAL_SIG, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, ZIP_UTF8_FLAG, true);
        cv.setUint16(10, meth, true);
        cv.setUint16(12, dt.dosTime, true);
        cv.setUint16(14, dt.dosDate, true);
        cv.setUint32(16, cVal, true);
        cv.setUint32(20, stored.byteLength, true);
        cv.setUint32(24, rBytes.byteLength, true);
        cv.setUint16(28, nBytes.byteLength, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, curOff, true);
        ch.set(nBytes, 46);

        localParts.push(lh, stored);
        centralParts.push(ch);
        curOff += lh.byteLength + stored.byteLength;
      }
      var cdOff = curOff;
      var cdSize = 0;
      for (var j = 0; j < centralParts.length; j++) cdSize += centralParts[j].byteLength;
      var eocd = new Uint8Array(22);
      var ev = new DataView(eocd.buffer);
      ev.setUint32(0, ZIP_EOCD_SIG, true);
      ev.setUint16(8, p.entries.length, true);
      ev.setUint16(10, p.entries.length, true);
      ev.setUint32(12, cdSize, true);
      ev.setUint32(16, cdOff, true);

      var archive = new Uint8Array(curOff + cdSize + 22);
      var pos = 0;
      for (var a = 0; a < localParts.length; a++) { archive.set(localParts[a], pos); pos += localParts[a].byteLength; }
      for (var b = 0; b < centralParts.length; b++) { archive.set(centralParts[b], pos); pos += centralParts[b].byteLength; }
      archive.set(eocd, pos);
      transfers.push(archive.buffer);
      return { result: { op: 'createZip', archiveBuffer: archive.buffer }, transfers: transfers };
    }

    var zBytes = new Uint8Array(p.zipBuffer);
    if (!zBytes || zBytes.byteLength < 22) throw new Error('Archive ZIP vide ou tronquée.');
    if (zBytes.byteLength > MAX_ARCHIVE) throw new Error('Archive ZIP rejetée : fichier trop volumineux (max 128 Mo).');
    var vw = new DataView(zBytes.buffer, zBytes.byteOffset, zBytes.byteLength);
    var eocdPos = -1;
    var minOff = Math.max(0, zBytes.byteLength - 65557);
    for (var s = zBytes.byteLength - 22; s >= minOff; s--) {
      if (vw.getUint32(s, true) === ZIP_EOCD_SIG) { eocdPos = s; break; }
    }
    if (eocdPos < 0) throw new Error('Signature de fin de répertoire central ZIP (EOCD) introuvable.');
    var count = vw.getUint16(eocdPos + 10, true);
    if (count > MAX_ENTRIES) throw new Error('Archive ZIP rejetée : trop d\\'entrées (' + count + ' > ' + MAX_ENTRIES + ').');
    var cSize = vw.getUint32(eocdPos + 12, true);
    var cOff = vw.getUint32(eocdPos + 16, true);
    if (cOff + cSize > zBytes.byteLength) throw new Error('Répertoire central ZIP hors limites.');

    var dec = new TextDecoder('utf-8');
    var outEntries = [];
    var seen = new Map();
    var cur = cOff;
    var cumBytes = 0;

    for (var idx = 0; idx < count; idx++) {
      if (cur + 46 > zBytes.byteLength) throw new Error('En-tête central ZIP tronqué.');
      if (vw.getUint32(cur, true) !== ZIP_CENTRAL_SIG) throw new Error('Signature d\\'entrée du répertoire central ZIP invalide.');
      var mth = vw.getUint16(cur + 10, true);
      var dTime = vw.getUint16(cur + 12, true);
      var dDate = vw.getUint16(cur + 14, true);
      var expCrc = vw.getUint32(cur + 16, true);
      var compSz = vw.getUint32(cur + 20, true);
      var uncompSz = vw.getUint32(cur + 24, true);
      var nLen = vw.getUint16(cur + 28, true);
      var xLen = vw.getUint16(cur + 30, true);
      var cmLen = vw.getUint16(cur + 32, true);
      var extAttr = vw.getUint32(cur + 38, true);
      var lhOff = vw.getUint32(cur + 42, true);
      var rName = dec.decode(zBytes.subarray(cur + 46, cur + 46 + nLen));
      cur += 46 + nLen + xLen + cmLen;

      if (rName.slice(-1) === '/' || ((extAttr & 0x10) !== 0 && uncompSz === 0)) continue;
      var cleanName = sanitizePath(rName);
      if (uncompSz > MAX_SINGLE) throw new Error('Archive ZIP rejetée : entrée "' + cleanName + '" trop volumineuse (protection anti-bombe ZIP).');
      var rem = MAX_TOTAL - cumBytes;
      if (uncompSz > rem) throw new Error('Archive ZIP rejetée : taille totale décompressée excessive (protection anti-bombe ZIP).');
      if (lhOff + 30 > zBytes.byteLength) throw new Error('En-tête local ZIP hors limites pour "' + cleanName + '".');
      if (vw.getUint32(lhOff, true) !== ZIP_LOCAL_SIG) throw new Error('Signature d\\'en-tête local ZIP invalide pour "' + cleanName + '".');
      var lnLen = vw.getUint16(lhOff + 26, true);
      var lxLen = vw.getUint16(lhOff + 28, true);
      var dStart = lhOff + 30 + lnLen + lxLen;
      var dEnd = dStart + compSz;
      if (dEnd > zBytes.byteLength) throw new Error('Données compressées tronquées pour "' + cleanName + '".');
      var rawSlice = zBytes.subarray(dStart, dEnd);
      var maxSt = Math.min(MAX_SINGLE, rem);
      var plain;
      if (mth === ZIP_STORE) {
        if (rawSlice.byteLength > maxSt) throw new Error('Archive ZIP rejetée : taille décompressée excessive (protection anti-bombe ZIP).');
        plain = rawSlice.slice();
      } else if (mth === ZIP_DEFLATE) {
        plain = await inflateRaw(rawSlice, maxSt);
      } else {
        throw new Error('Méthode de compression ZIP non prise en charge (' + mth + ') pour "' + cleanName + '".');
      }
      if (plain.byteLength !== uncompSz) {
        throw new Error('Taille décompressée incohérente pour "' + cleanName + '" (' + plain.byteLength + ' vs ' + uncompSz + ').');
      }
      cumBytes += plain.byteLength;
      var actCrc = crc32(plain);
      if (actCrc !== expCrc) throw new Error('Contrôle d\\'intégrité CRC32 échoué pour "' + cleanName + '".');
      var eBuf = toExactBuf(plain);
      var rec = {
        name: cleanName,
        buffer: eBuf,
        size: uncompSz,
        compressedSize: compSz,
        crc32: actCrc,
        method: mth,
        lastModifiedMs: dosToMs(dDate, dTime)
      };
      transfers.push(eBuf);
      if (seen.has(cleanName)) {
        outEntries[seen.get(cleanName)] = rec;
      } else {
        seen.set(cleanName, outEntries.length);
        outEntries.push(rec);
      }
    }
    return { result: { op: 'extractZip', entries: outEntries }, transfers: transfers };
  }

  workerScope.onmessage = function(ev) {
    var msg = ev && ev.data;
    if (!msg || typeof msg.id !== 'number' || !msg.payload) return;
    handlePayload(msg.payload).then(
      function(out) {
        workerScope.postMessage({ id: msg.id, ok: true, result: out.result }, out.transfers);
      },
      function(err) {
        workerScope.postMessage({
          id: msg.id,
          ok: false,
          error: err && err.message ? String(err.message) : String(err),
          errorCode: err && err.code ? String(err.code) : undefined
        });
      }
    );
  };
})(self);
`;

/**
 * Instancie un Worker simulé en mémoire à partir du script autonome exact `AUTONOMOUS_COMPUTE_WORKER_SOURCE`
 * afin de tester de manière 100 % déterministe le code interne du Worker dans Node.js.
 */
export function createInMemoryScriptWorkerForTest(): WorkerLikeInstance {
  let terminated = false;
  const hostSide: WorkerLikeInstance = {
    onmessage: null,
    onerror: null,
    postMessage(message: ComputeWorkerEnvelopeRequest) {
      if (terminated) throw new Error('Worker déjà terminé.');
      queueMicrotask(() => {
        if (terminated || !workerSelf.onmessage) return;
        workerSelf.onmessage({ data: message });
      });
    },
    terminate() {
      terminated = true;
      workerSelf.onmessage = null;
    },
  };

  const workerSelf: {
    crypto: Crypto | undefined;
    onmessage: ((ev: { data: ComputeWorkerEnvelopeRequest }) => void) | null;
    postMessage: (resp: ComputeWorkerEnvelopeResponse) => void;
  } = {
    crypto: globalThis.crypto,
    onmessage: null,
    postMessage(resp: ComputeWorkerEnvelopeResponse) {
      if (terminated) return;
      queueMicrotask(() => {
        if (!terminated && hostSide.onmessage) {
          hostSide.onmessage({ data: resp });
        }
      });
    },
  };

  const factory = new Function('self', AUTONOMOUS_COMPUTE_WORKER_SOURCE);
  factory(workerSelf);
  return hostSide;
}

function createBrowserBlobWorker(): WorkerLikeInstance | null {
  if (
    typeof Worker !== 'function' ||
    typeof Blob !== 'function' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }
  let blobUrl = '';
  try {
    const blob = new Blob([AUTONOMOUS_COMPUTE_WORKER_SOURCE], {
      type: 'application/javascript',
    });
    blobUrl = URL.createObjectURL(blob);
    const worker = new Worker(blobUrl);
    return worker as unknown as WorkerLikeInstance;
  } catch {
    return null;
  } finally {
    if (blobUrl && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }
  }
}

function collectTransferablesForRequest(payload: ComputeWorkerRequestPayload): Transferable[] {
  if (payload.op === 'sha256Hex') {
    return [payload.buffer];
  }
  if (payload.op === 'extractZip') {
    return [payload.zipBuffer];
  }
  if (payload.op === 'createZip') {
    return payload.entries.map((e) => e.buffer);
  }
  if (payload.op === 'encryptAesGcmPbkdf2') {
    return [payload.saltBuffer, payload.ivBuffer, payload.plaintextBuffer];
  }
  return [payload.saltBuffer, payload.ivBuffer, payload.ciphertextBuffer];
}

function copyBytesToDetachedBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

interface PendingWorkerJob {
  id: number;
  fallbackClone: ComputeWorkerRequestPayload;
  resolve: (res: ComputeWorkerResponsePayload) => void;
  reject: (err: Error) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

export class ComputeWorkerPool {
  private worker: WorkerLikeInstance | null = null;
  private workerUnavailablePermanently = false;
  private nextRequestId = 1;
  private readonly pendingJobs = new Map<number, PendingWorkerJob>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly idleTerminateMs: number;
  private readonly taskTimeoutMs: number;
  private readonly customWorkerFactory?: () => WorkerLikeInstance | null;
  private dispatchedToWorkerCount = 0;
  private fallbackExecutionCount = 0;

  constructor(options?: {
    idleTerminateMs?: number;
    taskTimeoutMs?: number;
    workerFactory?: () => WorkerLikeInstance | null;
  }) {
    this.idleTerminateMs =
      typeof options?.idleTerminateMs === 'number' && options.idleTerminateMs >= 10
        ? Math.trunc(options.idleTerminateMs)
        : WORKER_IDLE_TERMINATE_MS;
    this.taskTimeoutMs =
      typeof options?.taskTimeoutMs === 'number' && options.taskTimeoutMs >= 100
        ? Math.trunc(options.taskTimeoutMs)
        : WORKER_TASK_TIMEOUT_MS;
    this.customWorkerFactory = options?.workerFactory;
  }

  getStats(): {
    hasLiveWorker: boolean;
    pendingJobs: number;
    dispatchedToWorkerCount: number;
    fallbackExecutionCount: number;
  } {
    return {
      hasLiveWorker: this.worker !== null,
      pendingJobs: this.pendingJobs.size,
      dispatchedToWorkerCount: this.dispatchedToWorkerCount,
      fallbackExecutionCount: this.fallbackExecutionCount,
    };
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleTerminationIfEmpty(): void {
    this.clearIdleTimer();
    if (!this.worker || this.pendingJobs.size > 0) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.pendingJobs.size === 0) {
        this.terminateIdleWorkers();
      }
    }, this.idleTerminateMs);
    (this.idleTimer as unknown as { unref?: () => void })?.unref?.();
  }

  /**
   * Termine immédiatement le Worker s'il n'exécute aucune opération en cours
   * (appelé automatiquement après 30 s d'inactivité ou dès le passage de l'onglet en arrière-plan).
   */
  terminateIdleWorkers(): boolean {
    this.clearIdleTimer();
    if (!this.worker || this.pendingJobs.size > 0) {
      return false;
    }
    try {
      this.worker.terminate();
    } catch {
      // ignore
    }
    this.worker = null;
    return true;
  }

  dispose(): void {
    this.clearIdleTimer();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    for (const [, job] of this.pendingJobs) {
      clearTimeout(job.timeoutId);
      job.reject(new Error('ComputeWorkerPool fermé.'));
    }
    this.pendingJobs.clear();
  }

  private ensureWorkerInstance(): WorkerLikeInstance | null {
    if (this.worker) return this.worker;
    if (this.workerUnavailablePermanently && !this.customWorkerFactory) {
      return null;
    }
    const created = this.customWorkerFactory
      ? this.customWorkerFactory()
      : createBrowserBlobWorker();
    if (!created) {
      if (!this.customWorkerFactory) {
        this.workerUnavailablePermanently = true;
      }
      return null;
    }

    created.onmessage = (ev) => {
      const data = ev?.data;
      if (!data || typeof data.id !== 'number') return;
      const job = this.pendingJobs.get(data.id);
      if (!job) return;
      this.pendingJobs.delete(data.id);
      clearTimeout(job.timeoutId);
      this.scheduleIdleTerminationIfEmpty();

      if (data.ok && data.result) {
        job.resolve(data.result);
      } else {
        const err = new Error(data.error || 'Erreur dans le Worker de calcul.') as Error & {
          code?: string;
        };
        if (data.errorCode) err.code = data.errorCode;
        job.reject(err);
      }
    };

    created.onerror = () => {
      // Panne inattendue du Worker (ex. CSP stricte sur blob:) -> bascule transparente sur le fil courant
      const orphaned = Array.from(this.pendingJobs.values());
      this.pendingJobs.clear();
      try {
        created.terminate();
      } catch {
        // ignore
      }
      if (this.worker === created) {
        this.worker = null;
      }
      if (!this.customWorkerFactory) {
        this.workerUnavailablePermanently = true;
      }
      for (const job of orphaned) {
        clearTimeout(job.timeoutId);
        this.fallbackExecutionCount++;
        void executeWorkerTaskInProcess(job.fallbackClone).then(job.resolve, job.reject);
      }
    };

    this.worker = created;
    return created;
  }

  private clonePayloadForFallback(
    payload: ComputeWorkerRequestPayload
  ): ComputeWorkerRequestPayload {
    if (payload.op === 'sha256Hex') {
      return { op: 'sha256Hex', buffer: payload.buffer.slice(0) };
    }
    if (payload.op === 'extractZip') {
      return { op: 'extractZip', zipBuffer: payload.zipBuffer.slice(0) };
    }
    if (payload.op === 'createZip') {
      return {
        op: 'createZip',
        entries: payload.entries.map((e) => ({
          name: e.name,
          buffer: e.buffer.slice(0),
          lastModifiedMs: e.lastModifiedMs,
          forceStore: e.forceStore,
        })),
      };
    }
    if (payload.op === 'encryptAesGcmPbkdf2') {
      return {
        op: 'encryptAesGcmPbkdf2',
        secret: payload.secret,
        saltBuffer: payload.saltBuffer.slice(0),
        ivBuffer: payload.ivBuffer.slice(0),
        iterations: payload.iterations,
        plaintextBuffer: payload.plaintextBuffer.slice(0),
      };
    }
    return {
      op: 'decryptAesGcmPbkdf2',
      secret: payload.secret,
      saltBuffer: payload.saltBuffer.slice(0),
      ivBuffer: payload.ivBuffer.slice(0),
      iterations: payload.iterations,
      ciphertextBuffer: payload.ciphertextBuffer.slice(0),
    };
  }

  async execute(payload: ComputeWorkerRequestPayload): Promise<ComputeWorkerResponsePayload> {
    const worker = this.ensureWorkerInstance();
    if (!worker) {
      this.fallbackExecutionCount++;
      return executeWorkerTaskInProcess(payload);
    }

    this.clearIdleTimer();
    const id = this.nextRequestId++;
    const fallbackClone = this.clonePayloadForFallback(payload);
    const transfers = collectTransferablesForRequest(payload);

    return new Promise<ComputeWorkerResponsePayload>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        if (!this.pendingJobs.has(id)) return;
        this.pendingJobs.delete(id);
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        if (this.worker === worker) {
          this.worker = null;
        }
        this.fallbackExecutionCount++;
        void executeWorkerTaskInProcess(fallbackClone).then(resolve, reject);
      }, this.taskTimeoutMs);
      (timeoutId as unknown as { unref?: () => void })?.unref?.();

      this.pendingJobs.set(id, {
        id,
        fallbackClone,
        resolve,
        reject,
        timeoutId,
      });

      try {
        this.dispatchedToWorkerCount++;
        worker.postMessage({ id, payload }, transfers);
      } catch {
        this.pendingJobs.delete(id);
        clearTimeout(timeoutId);
        this.fallbackExecutionCount++;
        void executeWorkerTaskInProcess(fallbackClone).then(resolve, reject);
      }
    });
  }

  async createZip(entries: readonly WorkerZipSerializedInputEntry[]): Promise<Uint8Array> {
    const res = await this.execute({
      op: 'createZip',
      entries: entries.map((e) => ({
        name: e.name,
        buffer: copyBytesToDetachedBuffer(e.bytes),
        lastModifiedMs: typeof e.lastModifiedMs === 'number' ? e.lastModifiedMs : Date.now(),
        forceStore: Boolean(e.forceStore),
      })),
    });
    if (res.op !== 'createZip') throw new Error('Réponse Worker createZip invalide.');
    return new Uint8Array(res.archiveBuffer);
  }

  async extractZip(zipBytes: Uint8Array): Promise<WorkerZipExtractedRawEntry[]> {
    const res = await this.execute({
      op: 'extractZip',
      zipBuffer: copyBytesToDetachedBuffer(zipBytes),
    });
    if (res.op !== 'extractZip') throw new Error('Réponse Worker extractZip invalide.');
    return res.entries.map((e) => ({
      name: e.name,
      bytes: new Uint8Array(e.buffer),
      size: e.size,
      compressedSize: e.compressedSize,
      crc32: e.crc32,
      method: e.method,
      lastModifiedMs: e.lastModifiedMs,
    }));
  }

  async sha256Hex(bytes: Uint8Array): Promise<string> {
    const res = await this.execute({
      op: 'sha256Hex',
      buffer: copyBytesToDetachedBuffer(bytes),
    });
    if (res.op !== 'sha256Hex') throw new Error('Réponse Worker sha256Hex invalide.');
    return res.hex;
  }

  async encryptAesGcmPbkdf2(params: {
    secret: string;
    salt: Uint8Array;
    iv: Uint8Array;
    iterations: number;
    plaintext: Uint8Array;
  }): Promise<Uint8Array> {
    const res = await this.execute({
      op: 'encryptAesGcmPbkdf2',
      secret: params.secret,
      saltBuffer: copyBytesToDetachedBuffer(params.salt),
      ivBuffer: copyBytesToDetachedBuffer(params.iv),
      iterations: params.iterations,
      plaintextBuffer: copyBytesToDetachedBuffer(params.plaintext),
    });
    if (res.op !== 'encryptAesGcmPbkdf2') {
      throw new Error('Réponse Worker encryptAesGcmPbkdf2 invalide.');
    }
    return new Uint8Array(res.cipherBuffer);
  }

  async decryptAesGcmPbkdf2(params: {
    secret: string;
    salt: Uint8Array;
    iv: Uint8Array;
    iterations: number;
    ciphertext: Uint8Array;
  }): Promise<Uint8Array> {
    const res = await this.execute({
      op: 'decryptAesGcmPbkdf2',
      secret: params.secret,
      saltBuffer: copyBytesToDetachedBuffer(params.salt),
      ivBuffer: copyBytesToDetachedBuffer(params.iv),
      iterations: params.iterations,
      ciphertextBuffer: copyBytesToDetachedBuffer(params.ciphertext),
    });
    if (res.op !== 'decryptAesGcmPbkdf2') {
      throw new Error('Réponse Worker decryptAesGcmPbkdf2 invalide.');
    }
    return new Uint8Array(res.plainBuffer);
  }
}

export const defaultComputeWorkerPool = new ComputeWorkerPool();
