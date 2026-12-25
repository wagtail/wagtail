import { StreamBlockDefinition } from './blocks/StreamBlock';
import {
  type ClipboardResult,
  type StreamClipboardPayload,
} from './clipboardStorage';
import {
  type PreparedStreamBlock,
  prepareStreamBlockForPasteWithStreamDef,
  regenerateBlockIdsWithStreamDef,
} from './clipboardTraversal';

export {
  type ClearClipboardOptions,
  type ClipboardErrorCode,
  type ClipboardFailure,
  type ClipboardResult,
  type ClipboardStorageAdapter,
  type CreatePayloadOptions,
  type ReadClipboardOptions,
  STREAMFIELD_CLIPBOARD_FORMAT,
  STREAMFIELD_CLIPBOARD_MAX_BYTES,
  STREAMFIELD_CLIPBOARD_STORAGE_KEY,
  STREAMFIELD_CLIPBOARD_TTL_MS,
  STREAMFIELD_CLIPBOARD_VERSION,
  type StreamClipboardPayload,
  type WriteClipboardOptions,
  clearStreamClipboard,
  createStreamClipboardPayload,
  readStreamClipboard,
  serializeStreamClipboardPayload,
  validateStreamClipboardPayload,
  writeStreamClipboard,
} from './clipboardStorage';

export type { PreparedStreamBlock };

/**
 * Recursively regenerate sequence IDs using verified Wagtail block definitions.
 *
 * Leaf `FieldBlockDefinition` values (including chooser objects with foreign-key
 * `id` properties and serialized Draftail JSON strings) are returned untouched.
 * Unknown block definitions or malformed nested structures return an explicit error
 * rather than guessing or silently discarding data.
 */
export function regenerateBlockIds(
  blockDef: unknown,
  state: unknown,
): ClipboardResult<unknown> {
  return regenerateBlockIdsWithStreamDef(
    blockDef,
    state,
    StreamBlockDefinition,
  );
}

/**
 * Validate a clipboard payload against the destination `StreamBlockDefinition`
 * and return a paste-ready block object with fresh root and nested sequence IDs.
 */
export function prepareStreamBlockForPaste(
  destinationStreamBlockDef: StreamBlockDefinition,
  payload: StreamClipboardPayload,
): ClipboardResult<PreparedStreamBlock> {
  return prepareStreamBlockForPasteWithStreamDef(
    destinationStreamBlockDef,
    payload,
    StreamBlockDefinition,
  );
}
