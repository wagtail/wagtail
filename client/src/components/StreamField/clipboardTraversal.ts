import { v4 as uuidv4 } from 'uuid';

import { hasOwn } from '../../utils/hasOwn';
import { FieldBlockDefinition } from './blocks/FieldBlock';
import { ListBlockDefinition } from './blocks/ListBlock';
import { StaticBlockDefinition } from './blocks/StaticBlock';
import { StructBlockDefinition } from './blocks/StructBlock';
import {
  type ClipboardResult,
  type StreamClipboardPayload,
  failure,
  isPlainObject,
} from './clipboardStorage';

export interface StreamBlockDefinitionLike {
  childBlockDefsByName: Record<string, unknown>;
}

export type StreamBlockDefinitionConstructor = new (
  ...args: never[]
) => StreamBlockDefinitionLike;

export interface PreparedStreamBlock {
  type: string;
  id: string;
  value: unknown;
  collapsed: boolean;
}

/**
 * Recursively regenerate sequence IDs using verified Wagtail block definitions.
 *
 * Accepts `StreamBlockDefinitionClass` as a parameter to avoid circular imports
 * with `blocks/StreamBlock.js`. Leaf `FieldBlockDefinition` values (including
 * chooser objects with foreign-key `id` properties and serialized Draftail JSON
 * strings) are returned untouched.
 */
export function regenerateBlockIdsWithStreamDef(
  blockDef: unknown,
  state: unknown,
  StreamBlockDefinitionClass: StreamBlockDefinitionConstructor,
): ClipboardResult<unknown> {
  if (blockDef instanceof FieldBlockDefinition) {
    return { ok: true, data: state };
  }

  if (blockDef instanceof StaticBlockDefinition) {
    return { ok: true, data: null };
  }

  if (blockDef instanceof StreamBlockDefinitionClass) {
    if (!Array.isArray(state)) {
      return failure(
        'invalid_nested_data',
        'Expected an array value for StreamBlock.',
      );
    }

    const nextItems: Array<Record<string, unknown>> = [];
    for (const item of state) {
      if (
        !isPlainObject(item) ||
        typeof item.type !== 'string' ||
        !('value' in item)
      ) {
        return failure(
          'invalid_nested_data',
          'StreamBlock item is missing a valid type or value.',
        );
      }

      const childBlockDef = hasOwn(blockDef.childBlockDefsByName, item.type)
        ? blockDef.childBlockDefsByName[item.type]
        : undefined;
      if (!childBlockDef) {
        return failure(
          'incompatible_block_type',
          `Unknown nested StreamBlock type: "${item.type}".`,
        );
      }

      const childResult = regenerateBlockIdsWithStreamDef(
        childBlockDef,
        item.value,
        StreamBlockDefinitionClass,
      );
      if (!childResult.ok) {
        return childResult;
      }

      nextItems.push({
        ...item,
        id: uuidv4(),
        value: childResult.data,
      });
    }

    return { ok: true, data: nextItems };
  }

  if (blockDef instanceof ListBlockDefinition) {
    if (!Array.isArray(state)) {
      return failure(
        'invalid_nested_data',
        'Expected an array value for ListBlock.',
      );
    }

    const nextItems: Array<Record<string, unknown>> = [];
    for (const item of state) {
      if (!isPlainObject(item) || !('value' in item)) {
        return failure(
          'invalid_nested_data',
          'ListBlock item must be an object with a value property.',
        );
      }

      const childResult = regenerateBlockIdsWithStreamDef(
        blockDef.childBlockDef,
        item.value,
        StreamBlockDefinitionClass,
      );
      if (!childResult.ok) {
        return childResult;
      }

      nextItems.push({
        ...item,
        id: uuidv4(),
        value: childResult.data,
      });
    }

    return { ok: true, data: nextItems };
  }

  if (blockDef instanceof StructBlockDefinition) {
    if (!isPlainObject(state)) {
      return failure(
        'invalid_nested_data',
        'Expected an object value for StructBlock.',
      );
    }

    const nextState: Record<string, unknown> = {};
    for (const key of Object.keys(state)) {
      const childBlockDef = hasOwn(blockDef.childBlockDefsByName, key)
        ? blockDef.childBlockDefsByName[key]
        : undefined;
      if (!childBlockDef) {
        return failure(
          'incompatible_block_type',
          `Unknown StructBlock field: "${key}".`,
        );
      }

      const childResult = regenerateBlockIdsWithStreamDef(
        childBlockDef,
        state[key],
        StreamBlockDefinitionClass,
      );
      if (!childResult.ok) {
        return childResult;
      }

      nextState[key] = childResult.data;
    }

    return { ok: true, data: nextState };
  }

  return failure(
    'unsupported_block_definition',
    'Block definition cannot be safely traversed for clipboard paste.',
  );
}

/**
 * Validate a clipboard payload against the destination `StreamBlockDefinition`
 * and return a paste-ready block object with fresh root and nested sequence IDs.
 */
export function prepareStreamBlockForPasteWithStreamDef(
  destinationStreamBlockDef: StreamBlockDefinitionLike,
  payload: StreamClipboardPayload,
  StreamBlockDefinitionClass: StreamBlockDefinitionConstructor,
): ClipboardResult<PreparedStreamBlock> {
  if (!(destinationStreamBlockDef instanceof StreamBlockDefinitionClass)) {
    return failure(
      'unsupported_block_definition',
      'Destination must be a StreamBlockDefinition.',
    );
  }

  const childBlockDef = hasOwn(
    destinationStreamBlockDef.childBlockDefsByName,
    payload.type,
  )
    ? destinationStreamBlockDef.childBlockDefsByName[payload.type]
    : undefined;
  if (!childBlockDef) {
    return failure(
      'incompatible_block_type',
      `Block type "${payload.type}" is not allowed in this StreamField.`,
    );
  }

  const regenerated = regenerateBlockIdsWithStreamDef(
    childBlockDef,
    payload.value,
    StreamBlockDefinitionClass,
  );
  if (!regenerated.ok) {
    return regenerated;
  }

  return {
    ok: true,
    data: {
      type: payload.type,
      id: uuidv4(),
      value: regenerated.data,
      collapsed: payload.collapsed,
    },
  };
}
