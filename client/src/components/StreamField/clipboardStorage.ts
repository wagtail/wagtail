export const STREAMFIELD_CLIPBOARD_FORMAT = 'wagtail-streamfield-block';
export const STREAMFIELD_CLIPBOARD_VERSION = 1;
export const STREAMFIELD_CLIPBOARD_STORAGE_KEY =
  'wagtail:streamfield-clipboard';
/** Default time-to-live for stored payloads: 24 hours. */
export const STREAMFIELD_CLIPBOARD_TTL_MS = 24 * 60 * 60 * 1000;
/** Default maximum serialized payload size: 1 MiB (UTF-8 bytes via TextEncoder). */
export const STREAMFIELD_CLIPBOARD_MAX_BYTES = 1024 * 1024;

export interface StreamClipboardPayload {
  format: typeof STREAMFIELD_CLIPBOARD_FORMAT;
  version: typeof STREAMFIELD_CLIPBOARD_VERSION;
  kind: 'stream';
  type: string;
  value: unknown;
  collapsed: boolean;
  copiedAt: number;
  expiresAt: number;
}

export type ClipboardErrorCode =
  | 'empty'
  | 'malformed_json'
  | 'invalid_format'
  | 'unsupported_version'
  | 'missing_fields'
  | 'expired'
  | 'payload_too_large'
  | 'serialization_error'
  | 'storage_unavailable'
  | 'storage_write_failed'
  | 'incompatible_block_type'
  | 'invalid_nested_data'
  | 'unsupported_block_definition';

export interface ClipboardFailure {
  ok: false;
  error: ClipboardErrorCode;
  message: string;
}

export type ClipboardResult<T> = { ok: true; data: T } | ClipboardFailure;

export interface ClipboardStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CreatePayloadOptions {
  type: string;
  /** Must come from `child.getDuplicatedState().value`, never raw Draftail EditorState. */
  value: unknown;
  collapsed?: boolean;
  now?: number;
  ttlMs?: number;
}

export interface ReadClipboardOptions {
  storage?: ClipboardStorageAdapter | null;
  storageKey?: string;
  now?: number;
}

export interface WriteClipboardOptions {
  storage?: ClipboardStorageAdapter | null;
  storageKey?: string;
  maxBytes?: number;
}

export interface ClearClipboardOptions {
  storage?: ClipboardStorageAdapter | null;
  storageKey?: string;
}

function getDefaultStorage(): ClipboardStorageAdapter | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function getUtf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function failure(
  error: ClipboardErrorCode,
  message: string,
): ClipboardFailure {
  return { ok: false, error, message };
}

/**
 * Create a versioned, expiring clipboard payload for a single StreamBlock child.
 *
 * Callers should pass `child.getDuplicatedState().value` (never raw `getState()`
 * or Draftail `EditorState` instances). Block IDs and `blockDefId` are omitted.
 */
export function createStreamClipboardPayload({
  type,
  value,
  collapsed = false,
  now = Date.now(),
  ttlMs = STREAMFIELD_CLIPBOARD_TTL_MS,
}: CreatePayloadOptions): ClipboardResult<StreamClipboardPayload> {
  if (typeof type !== 'string' || type.length === 0) {
    return failure('missing_fields', 'Block type must be a non-empty string.');
  }

  if (!isFiniteTimestamp(now) || !isFiniteTimestamp(ttlMs)) {
    return failure('missing_fields', 'Timestamps must be finite numbers.');
  }

  const payload: StreamClipboardPayload = {
    format: STREAMFIELD_CLIPBOARD_FORMAT,
    version: STREAMFIELD_CLIPBOARD_VERSION,
    kind: 'stream',
    type,
    value,
    collapsed: Boolean(collapsed),
    copiedAt: now,
    expiresAt: now + ttlMs,
  };

  return { ok: true, data: payload };
}

/**
 * Validate an untrusted parsed value as a `StreamClipboardPayload`.
 */
export function validateStreamClipboardPayload(
  raw: unknown,
  now: number = Date.now(),
): ClipboardResult<StreamClipboardPayload> {
  if (!isPlainObject(raw)) {
    return failure('invalid_format', 'Clipboard payload must be an object.');
  }

  if (raw.format !== STREAMFIELD_CLIPBOARD_FORMAT) {
    return failure('invalid_format', 'Unrecognized clipboard format.');
  }

  if (raw.version !== STREAMFIELD_CLIPBOARD_VERSION) {
    return failure(
      'unsupported_version',
      `Unsupported clipboard payload version: ${String(raw.version)}.`,
    );
  }

  if (
    raw.kind !== 'stream' ||
    typeof raw.type !== 'string' ||
    raw.type.length === 0 ||
    !('value' in raw) ||
    typeof raw.collapsed !== 'boolean' ||
    !isFiniteTimestamp(raw.copiedAt) ||
    !isFiniteTimestamp(raw.expiresAt)
  ) {
    return failure(
      'missing_fields',
      'Clipboard payload is missing required properties.',
    );
  }

  if (raw.expiresAt <= now) {
    return failure('expired', 'Clipboard payload has expired.');
  }

  return {
    ok: true,
    data: {
      format: STREAMFIELD_CLIPBOARD_FORMAT,
      version: STREAMFIELD_CLIPBOARD_VERSION,
      kind: 'stream',
      type: raw.type,
      value: raw.value,
      collapsed: raw.collapsed,
      copiedAt: raw.copiedAt,
      expiresAt: raw.expiresAt,
    },
  };
}

/**
 * Serialize a payload to JSON while enforcing a maximum byte size.
 */
export function serializeStreamClipboardPayload(
  payload: StreamClipboardPayload,
  maxBytes: number = STREAMFIELD_CLIPBOARD_MAX_BYTES,
): ClipboardResult<string> {
  let serialized: string;
  try {
    serialized = JSON.stringify(payload);
  } catch {
    return failure(
      'serialization_error',
      'Block data could not be serialized to JSON.',
    );
  }

  if (getUtf8ByteLength(serialized) > maxBytes) {
    return failure(
      'payload_too_large',
      `Clipboard payload exceeds maximum size of ${maxBytes} bytes.`,
    );
  }

  return { ok: true, data: serialized };
}

/**
 * Write a clipboard payload to the configured storage adapter (defaults to `localStorage`).
 *
 * NOTE (shared-machine privacy): Clearing the clipboard on logout or scoping keys
 * per user is intentionally deferred out of Stage 1. Payloads expire via `expiresAt`.
 */
export function writeStreamClipboard(
  payload: StreamClipboardPayload,
  options: WriteClipboardOptions = {},
): ClipboardResult<StreamClipboardPayload> {
  const storage =
    options.storage === undefined ? getDefaultStorage() : options.storage;
  const storageKey = options.storageKey ?? STREAMFIELD_CLIPBOARD_STORAGE_KEY;
  const maxBytes = options.maxBytes ?? STREAMFIELD_CLIPBOARD_MAX_BYTES;

  if (!storage) {
    return failure('storage_unavailable', 'Clipboard storage is unavailable.');
  }

  const serialized = serializeStreamClipboardPayload(payload, maxBytes);
  if (!serialized.ok) {
    return serialized;
  }

  try {
    storage.setItem(storageKey, serialized.data);
  } catch {
    return failure(
      'storage_write_failed',
      'Failed to write block data to clipboard storage.',
    );
  }

  return { ok: true, data: payload };
}

/**
 * Read and validate a clipboard payload from the configured storage adapter.
 */
export function readStreamClipboard(
  options: ReadClipboardOptions = {},
): ClipboardResult<StreamClipboardPayload> {
  const storage =
    options.storage === undefined ? getDefaultStorage() : options.storage;
  const storageKey = options.storageKey ?? STREAMFIELD_CLIPBOARD_STORAGE_KEY;
  const now = options.now ?? Date.now();

  if (!storage) {
    return failure('storage_unavailable', 'Clipboard storage is unavailable.');
  }

  let rawText: string | null;
  try {
    rawText = storage.getItem(storageKey);
  } catch {
    return failure('storage_unavailable', 'Clipboard storage is unavailable.');
  }

  if (rawText === null || rawText.length === 0) {
    return failure('empty', 'No copied StreamField block found.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return failure('malformed_json', 'Clipboard data is not valid JSON.');
  }

  return validateStreamClipboardPayload(parsed, now);
}

/**
 * Remove the stored StreamField clipboard entry if storage is available.
 */
export function clearStreamClipboard(
  options: ClearClipboardOptions = {},
): boolean {
  const storage =
    options.storage === undefined ? getDefaultStorage() : options.storage;
  const storageKey = options.storageKey ?? STREAMFIELD_CLIPBOARD_STORAGE_KEY;

  if (!storage) {
    return false;
  }

  try {
    storage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}
