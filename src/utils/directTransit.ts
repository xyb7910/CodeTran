export type DirectTransitPayloadType = 'source' | 'workspace';

export interface DecodedDirectTransit {
  payloadType: DirectTransitPayloadType;
  payload: unknown;
  readOnly: boolean;
  requiresPassword?: boolean;
}

const UNENCRYPTED_DEFLATE_PREFIX = 'ct1:';
const UNENCRYPTED_RAW_PREFIX = 'ct0:';
const ENCRYPTED_DEFLATE_PREFIX = 'ct1p:';
const ENCRYPTED_RAW_PREFIX = 'ct0p:';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readAllStream(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.length;
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

async function compressPayloadBytes(raw: Uint8Array): Promise<{ bytes: Uint8Array; compressed: boolean }> {
  if (typeof CompressionStream === 'undefined') {
    return { bytes: raw, compressed: false };
  }
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  await writer.write(new Uint8Array(raw));
  await writer.close();
  const compressedBytes = await readAllStream(cs.readable);
  return { bytes: compressedBytes, compressed: true };
}

async function decompressPayloadBytes(bytes: Uint8Array, compressed: boolean): Promise<Uint8Array> {
  if (!compressed) return bytes;
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  return readAllStream(ds.readable);
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encodeDirectTransitToken(params: {
  payloadType: DirectTransitPayloadType;
  payload: unknown;
  readOnly: boolean;
  password?: string;
}): Promise<{ token: string; encrypted: boolean }> {
  const json = JSON.stringify({
    v: 1,
    t: params.payloadType,
    ro: params.readOnly,
    p: params.payload,
  });
  const rawBytes = new TextEncoder().encode(json);
  const { bytes, compressed } = await compressPayloadBytes(rawBytes);

  const pwd = params.password?.trim() || '';
  if (!pwd) {
    const prefix = compressed ? UNENCRYPTED_DEFLATE_PREFIX : UNENCRYPTED_RAW_PREFIX;
    return { token: `${prefix}${toBase64Url(bytes)}`, encrypted: false };
  }

  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API unavailable for password encryption');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(pwd, salt);
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new Uint8Array(bytes)
  );
  const cipherBytes = new Uint8Array(encryptedBuf);
  const combined = new Uint8Array(salt.length + iv.length + cipherBytes.length);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(cipherBytes, salt.length + iv.length);

  const prefix = compressed ? ENCRYPTED_DEFLATE_PREFIX : ENCRYPTED_RAW_PREFIX;
  return { token: `${prefix}${toBase64Url(combined)}`, encrypted: true };
}

export function extractDirectTransitToken(rawInput: string): { token: string; encrypted: boolean } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/?') || trimmed.startsWith('?')) {
    try {
      const url = new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
      const queryToken = url.searchParams.get('t');
      if (queryToken) {
        candidate = queryToken.trim();
      } else if (url.hash) {
        const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
        const hashToken = hashParams.get('t');
        if (hashToken) candidate = hashToken.trim();
      }
    } catch {
      return null;
    }
  }

  if (
    candidate.startsWith(UNENCRYPTED_DEFLATE_PREFIX) ||
    candidate.startsWith(UNENCRYPTED_RAW_PREFIX)
  ) {
    return { token: candidate, encrypted: false };
  }
  if (
    candidate.startsWith(ENCRYPTED_DEFLATE_PREFIX) ||
    candidate.startsWith(ENCRYPTED_RAW_PREFIX)
  ) {
    return { token: candidate, encrypted: true };
  }
  return null;
}

export async function decodeDirectTransitToken(
  rawToken: string,
  password?: string
): Promise<DecodedDirectTransit> {
  const extracted = extractDirectTransitToken(rawToken);
  if (!extracted) {
    throw new Error('INVALID_TOKEN');
  }
  const { token, encrypted } = extracted;
  const compressed =
    token.startsWith(UNENCRYPTED_DEFLATE_PREFIX) || token.startsWith(ENCRYPTED_DEFLATE_PREFIX);
  const encodedBody = token.slice(token.indexOf(':') + 1);
  if (!encodedBody) {
    throw new Error('INVALID_TOKEN');
  }

  let plainCompressedBytes: Uint8Array;
  if (!encrypted) {
    plainCompressedBytes = fromBase64Url(encodedBody);
  } else {
    const pwd = password?.trim() || '';
    if (!pwd) {
      return {
        payloadType: 'workspace',
        payload: null,
        readOnly: true,
        requiresPassword: true,
      };
    }
    const combined = fromBase64Url(encodedBody);
    if (combined.length <= 28) {
      throw new Error('INVALID_TOKEN');
    }
    const salt = combined.subarray(0, 16);
    const iv = combined.subarray(16, 28);
    const cipher = combined.subarray(28);
    const key = await deriveAesKey(pwd, salt);
    try {
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(iv) },
        key,
        new Uint8Array(cipher)
      );
      plainCompressedBytes = new Uint8Array(plainBuf);
    } catch {
      throw new Error('WRONG_PASSWORD');
    }
  }

  const rawJsonBytes = await decompressPayloadBytes(plainCompressedBytes, compressed);
  const parsed = JSON.parse(new TextDecoder().decode(rawJsonBytes)) as {
    v?: unknown;
    t?: unknown;
    ro?: unknown;
    p?: unknown;
  };
  if (
    !parsed ||
    (parsed.t !== 'source' && parsed.t !== 'workspace') ||
    parsed.p === undefined ||
    parsed.p === null
  ) {
    throw new Error('INVALID_TOKEN');
  }

  return {
    payloadType: parsed.t,
    payload: parsed.p,
    readOnly: parsed.ro !== false,
    requiresPassword: false,
  };
}
