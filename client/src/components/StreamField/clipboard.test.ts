import * as uuid from 'uuid';

import { FieldBlockDefinition } from './blocks/FieldBlock';
import { ListBlockDefinition } from './blocks/ListBlock';
import { StaticBlockDefinition } from './blocks/StaticBlock';
import { StreamBlockDefinition } from './blocks/StreamBlock';
import {
  BlockGroupDefinition,
  StructBlockDefinition,
} from './blocks/StructBlock';
import {
  type ClipboardStorageAdapter,
  STREAMFIELD_CLIPBOARD_FORMAT,
  STREAMFIELD_CLIPBOARD_STORAGE_KEY,
  STREAMFIELD_CLIPBOARD_TTL_MS,
  STREAMFIELD_CLIPBOARD_VERSION,
  clearStreamClipboard,
  createStreamClipboardPayload,
  prepareStreamBlockForPaste,
  readStreamClipboard,
  regenerateBlockIds,
  validateStreamClipboardPayload,
  writeStreamClipboard,
} from './clipboard';

jest.mock('uuid');

class MemoryStorage implements ClipboardStorageAdapter {
  store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }
}

function makeFieldDef(name: string): FieldBlockDefinition {
  return new FieldBlockDefinition(name, {}, { label: name });
}

function makeStructDef(
  name: string,
  childDefs: unknown[],
): StructBlockDefinition {
  return new StructBlockDefinition(name, childDefs, {
    required: false,
    label: name,
    description: '',
    blockDefId: `blockdef-${name}`,
    isPreviewable: false,
    collapsed: false,
    icon: 'placeholder',
    classname: '',
    attrs: {},
    formLayout: new BlockGroupDefinition({
      icon: 'placeholder',
      classname: '',
      attrs: {},
      children: [],
      settings: [],
      heading: name,
      cleanName: name,
    }),
  });
}

function makeStreamDef(
  name: string,
  childDefs: unknown[],
): StreamBlockDefinition {
  return new StreamBlockDefinition(name, [['', childDefs]], {}, {});
}

describe('StreamField clipboard foundation', () => {
  let uuidCounter: number;
  let uuidSpy: jest.SpyInstance;

  beforeEach(() => {
    uuidCounter = 0;
    uuidSpy = jest.spyOn(uuid, 'v4') as unknown as jest.SpyInstance;
    uuidSpy.mockImplementation(() => {
      uuidCounter += 1;
      return `uuid-${uuidCounter}`;
    });
  });

  afterEach(() => {
    uuidSpy.mockRestore();
  });

  test('creates a valid versioned payload', () => {
    const now = 1_700_000_000_000;
    const result = createStreamClipboardPayload({
      type: 'heading',
      value: 'Hello world',
      collapsed: true,
      now,
    });

    expect(result).toEqual({
      ok: true,
      data: {
        format: STREAMFIELD_CLIPBOARD_FORMAT,
        version: STREAMFIELD_CLIPBOARD_VERSION,
        kind: 'stream',
        type: 'heading',
        value: 'Hello world',
        collapsed: true,
        copiedAt: now,
        expiresAt: now + STREAMFIELD_CLIPBOARD_TTL_MS,
      },
    });
  });

  test('writes, reads, and clears a payload in storage', () => {
    const storage = new MemoryStorage();
    const now = 1_700_000_000_000;
    const created = createStreamClipboardPayload({
      type: 'paragraph',
      value: 'Body text',
      now,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const written = writeStreamClipboard(created.data, { storage });
    expect(written.ok).toBe(true);

    const read = readStreamClipboard({ storage, now: now + 1000 });
    expect(read).toEqual({ ok: true, data: created.data });

    expect(clearStreamClipboard({ storage })).toBe(true);
    expect(readStreamClipboard({ storage, now: now + 1000 })).toMatchObject({
      ok: false,
      error: 'empty',
    });
  });

  test('handles malformed JSON safely', () => {
    const storage = new MemoryStorage();
    storage.setItem(STREAMFIELD_CLIPBOARD_STORAGE_KEY, '{not-valid-json');

    expect(readStreamClipboard({ storage })).toMatchObject({
      ok: false,
      error: 'malformed_json',
    });
  });

  test('rejects invalid payload format', () => {
    expect(
      validateStreamClipboardPayload({ format: 'other', version: 1 }),
    ).toMatchObject({
      ok: false,
      error: 'invalid_format',
    });
  });

  test('rejects unsupported payload version', () => {
    expect(
      validateStreamClipboardPayload({
        format: STREAMFIELD_CLIPBOARD_FORMAT,
        version: 99,
      }),
    ).toMatchObject({
      ok: false,
      error: 'unsupported_version',
    });
  });

  test('rejects payloads missing required properties', () => {
    expect(
      validateStreamClipboardPayload({
        format: STREAMFIELD_CLIPBOARD_FORMAT,
        version: STREAMFIELD_CLIPBOARD_VERSION,
        kind: 'stream',
        type: 'heading',
      }),
    ).toMatchObject({
      ok: false,
      error: 'missing_fields',
    });
  });

  test('rejects expired payloads', () => {
    const now = 1_700_000_000_000;
    const created = createStreamClipboardPayload({
      type: 'heading',
      value: 'Old heading',
      now,
      ttlMs: 1_000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(
      validateStreamClipboardPayload(created.data, now + 1_000),
    ).toMatchObject({
      ok: false,
      error: 'expired',
    });
  });

  test('handles unavailable storage gracefully', () => {
    const created = createStreamClipboardPayload({
      type: 'heading',
      value: 'Text',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(writeStreamClipboard(created.data, { storage: null })).toMatchObject(
      { ok: false, error: 'storage_unavailable' },
    );
    expect(readStreamClipboard({ storage: null })).toMatchObject({
      ok: false,
      error: 'storage_unavailable',
    });
    expect(clearStreamClipboard({ storage: null })).toBe(false);
  });

  test('handles storage quota errors without claiming success', () => {
    const failingStorage: ClipboardStorageAdapter = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    const created = createStreamClipboardPayload({
      type: 'heading',
      value: 'Text',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(
      writeStreamClipboard(created.data, { storage: failingStorage }),
    ).toMatchObject({
      ok: false,
      error: 'storage_write_failed',
    });
  });

  test('rejects oversized payloads', () => {
    const storage = new MemoryStorage();
    const created = createStreamClipboardPayload({
      type: 'paragraph',
      value: 'a'.repeat(500),
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(
      writeStreamClipboard(created.data, { storage, maxBytes: 100 }),
    ).toMatchObject({
      ok: false,
      error: 'payload_too_large',
    });
    expect(storage.getItem(STREAMFIELD_CLIPBOARD_STORAGE_KEY)).toBeNull();
  });

  test('regenerates unique root IDs on repeated paste', () => {
    const headingDef = makeFieldDef('heading');
    const streamDef = makeStreamDef('body', [headingDef]);
    const created = createStreamClipboardPayload({
      type: 'heading',
      value: 'Title',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const first = prepareStreamBlockForPaste(streamDef, created.data);
    const second = prepareStreamBlockForPaste(streamDef, created.data);

    expect(first).toEqual({
      ok: true,
      data: { type: 'heading', id: 'uuid-1', value: 'Title', collapsed: false },
    });
    expect(second).toEqual({
      ok: true,
      data: { type: 'heading', id: 'uuid-2', value: 'Title', collapsed: false },
    });
  });

  test('regenerates nested StreamBlock IDs', () => {
    const nestedStreamDef = makeStreamDef('content', [makeFieldDef('text')]);
    const rootStreamDef = makeStreamDef('body', [nestedStreamDef]);

    const result = regenerateBlockIds(nestedStreamDef, [
      { type: 'text', id: 'old-1', value: 'One' },
      { type: 'text', id: 'old-2', value: 'Two' },
    ]);

    expect(result).toEqual({
      ok: true,
      data: [
        { type: 'text', id: 'uuid-1', value: 'One' },
        { type: 'text', id: 'uuid-2', value: 'Two' },
      ],
    });

    const created = createStreamClipboardPayload({
      type: 'content',
      value: [{ type: 'text', id: 'old-3', value: 'Three' }],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const prepared = prepareStreamBlockForPaste(rootStreamDef, created.data);
    expect(prepared).toEqual({
      ok: true,
      data: {
        type: 'content',
        id: 'uuid-4',
        value: [{ type: 'text', id: 'uuid-3', value: 'Three' }],
        collapsed: false,
      },
    });
  });

  test('regenerates nested ListBlock IDs', () => {
    const listDef = new ListBlockDefinition(
      'items',
      makeFieldDef('item'),
      '',
      {},
    );

    const result = regenerateBlockIds(listDef, [
      { id: 'old-list-1', value: 'Alpha' },
      { id: 'old-list-2', value: 'Beta' },
    ]);

    expect(result).toEqual({
      ok: true,
      data: [
        { id: 'uuid-1', value: 'Alpha' },
        { id: 'uuid-2', value: 'Beta' },
      ],
    });
  });

  test('traverses StructBlock and preserves chooser IDs and serialized rich text', () => {
    const richTextJson = JSON.stringify({
      blocks: [{ key: 'abc', text: 'Hello', type: 'unstyled' }],
      entityMap: {},
    });
    const chooserState = {
      id: 42,
      title: 'Hero image',
      preview: { url: '/img.jpg' },
    };

    const innerListDef = new ListBlockDefinition(
      'links',
      makeStructDef('link', [makeFieldDef('label'), makeFieldDef('image')]),
      {},
      {},
    );
    const cardDef = makeStructDef('card', [
      makeFieldDef('body'),
      makeFieldDef('image'),
      makeFieldDef('static_note'),
      innerListDef,
    ]);

    // Replace static_note with a real StaticBlockDefinition
    const staticDef = new StaticBlockDefinition('static_note', {
      text: 'Note',
    });
    cardDef.childBlockDefsByName.static_note = staticDef;

    const result = regenerateBlockIds(cardDef, {
      body: richTextJson,
      image: chooserState,
      static_note: 'ignored',
      links: [
        {
          id: 'old-link-id',
          value: { label: 'Docs', image: { id: 99, title: 'Icon' } },
        },
      ],
    });

    expect(result).toEqual({
      ok: true,
      data: {
        body: richTextJson,
        image: { id: 42, title: 'Hero image', preview: { url: '/img.jpg' } },
        static_note: null,
        links: [
          {
            id: 'uuid-1',
            value: { label: 'Docs', image: { id: 99, title: 'Icon' } },
          },
        ],
      },
    });
  });

  test('fails safely on unknown block definitions and incompatible types', () => {
    class CustomUnknownBlockDefinition {
      name = 'custom';
    }
    const unknownDef = new CustomUnknownBlockDefinition();

    expect(regenerateBlockIds(unknownDef, { id: 'keep-me' })).toMatchObject({
      ok: false,
      error: 'unsupported_block_definition',
    });

    const streamDef = makeStreamDef('body', [makeFieldDef('heading')]);
    const created = createStreamClipboardPayload({
      type: 'missing_type',
      value: 'Nope',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(prepareStreamBlockForPaste(streamDef, created.data)).toMatchObject({
      ok: false,
      error: 'incompatible_block_type',
    });
  });

  test('rejects malformed nested StreamBlock and StructBlock data', () => {
    const nestedStreamDef = makeStreamDef('content', [makeFieldDef('text')]);
    expect(regenerateBlockIds(nestedStreamDef, 'not-an-array')).toMatchObject({
      ok: false,
      error: 'invalid_nested_data',
    });
    expect(
      regenerateBlockIds(nestedStreamDef, [{ type: 'unknown', value: 'x' }]),
    ).toMatchObject({
      ok: false,
      error: 'incompatible_block_type',
    });

    const structDef = makeStructDef('card', [makeFieldDef('title')]);
    expect(
      regenerateBlockIds(structDef, { title: 'Ok', extra: 'Bad' }),
    ).toMatchObject({
      ok: false,
      error: 'incompatible_block_type',
    });
  });

  test('regenerates IDs across deeply nested List -> Struct -> Stream while preserving chooser IDs', () => {
    const innerStreamDef = makeStreamDef('sections', [makeFieldDef('note')]);
    const itemStructDef = makeStructDef('section_group', [
      makeFieldDef('image'),
      innerStreamDef,
    ]);
    const listDef = new ListBlockDefinition('groups', itemStructDef, {}, {});

    const result = regenerateBlockIds(listDef, [
      {
        id: 'old-list-1',
        value: {
          image: { id: 77, title: 'Cover' },
          sections: [{ type: 'note', id: 'old-stream-1', value: 'Deep note' }],
        },
      },
    ]);

    expect(result).toEqual({
      ok: true,
      data: [
        {
          id: 'uuid-2',
          value: {
            image: { id: 77, title: 'Cover' },
            sections: [{ type: 'note', id: 'uuid-1', value: 'Deep note' }],
          },
        },
      ],
    });
  });

  test('enforces exact UTF-8 payload byte-size boundary', () => {
    const storage = new MemoryStorage();
    const created = createStreamClipboardPayload({
      type: 'heading',
      value: 'exact',
      now: 1_700_000_000_000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const exactBytes = JSON.stringify(created.data).length;
    expect(
      writeStreamClipboard(created.data, { storage, maxBytes: exactBytes }).ok,
    ).toBe(true);
    expect(
      writeStreamClipboard(created.data, { storage, maxBytes: exactBytes - 1 }),
    ).toMatchObject({ ok: false, error: 'payload_too_large' });
  });

  test('stored clipboard payload is isolated from later source object mutation', () => {
    const storage = new MemoryStorage();
    const sourceValue = { title: 'Original' };
    const created = createStreamClipboardPayload({
      type: 'card',
      value: sourceValue,
      now: 1_700_000_000_000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(writeStreamClipboard(created.data, { storage }).ok).toBe(true);
    sourceValue.title = 'Mutated';

    const readBack = readStreamClipboard({
      storage,
      now: 1_700_000_000_000,
    });
    expect(readBack.ok).toBe(true);
    if (!readBack.ok) return;
    expect(readBack.data.value).toEqual({ title: 'Original' });
  });

  test.each(['toString', 'constructor', 'valueOf', '__proto__'])(
    'rejects prototype property name "%s" across StreamBlock and StructBlock lookups',
    (protoKey) => {
      const rootStreamDef = makeStreamDef('body', [makeFieldDef('heading')]);
      const payloadResult = createStreamClipboardPayload({
        type: protoKey,
        value: 'unsafe',
      });
      expect(payloadResult.ok).toBe(true);
      if (!payloadResult.ok) return;

      const snapshotBefore = JSON.stringify(payloadResult.data);
      expect(
        prepareStreamBlockForPaste(rootStreamDef, payloadResult.data),
      ).toMatchObject({
        ok: false,
        error: 'incompatible_block_type',
      });
      expect(JSON.stringify(payloadResult.data)).toBe(snapshotBefore);

      const nestedStreamDef = makeStreamDef('content', [makeFieldDef('text')]);
      expect(
        regenerateBlockIds(nestedStreamDef, [{ type: protoKey, value: 'x' }]),
      ).toMatchObject({
        ok: false,
        error: 'incompatible_block_type',
      });

      const structDef = makeStructDef('card', [makeFieldDef('title')]);
      const structState: Record<string, unknown> = { title: 'Ok' };
      Object.defineProperty(structState, protoKey, {
        value: 'unsafe',
        enumerable: true,
        configurable: true,
      });
      expect(regenerateBlockIds(structDef, structState)).toMatchObject({
        ok: false,
        error: 'incompatible_block_type',
      });
    },
  );
});
