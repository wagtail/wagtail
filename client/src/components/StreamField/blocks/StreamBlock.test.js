import $ from 'jquery';
import * as uuid from 'uuid';
import {
  STREAMFIELD_CLIPBOARD_FORMAT,
  STREAMFIELD_CLIPBOARD_STORAGE_KEY,
  STREAMFIELD_CLIPBOARD_VERSION,
  createStreamClipboardPayload,
  readStreamClipboard,
  writeStreamClipboard,
} from '../clipboard';
import { FieldBlockDefinition } from './FieldBlock';
import { ListBlockDefinition } from './ListBlock';
import { StreamBlockDefinition } from './StreamBlock';
import { BlockGroupDefinition, StructBlockDefinition } from './StructBlock';

// Mock uuid for consistent snapshot results
jest.mock('uuid');
const uuidSpy = jest.spyOn(uuid, 'v4');
uuidSpy.mockReturnValue('fake-uuid-v4-value');

window.$ = $;

window.comments = {
  getContentPath: jest.fn(),
};

// Define some callbacks in global scope that can be mocked in tests
let constructor = (_widgetName, _name, _id, _initialState) => {};
let setState = (_widgetName, _state) => {};
let getState = (_widgetName) => {};
let getValue = (_widgetName) => {};
let focus = (_widgetName) => {};

class DummyWidgetDefinition {
  constructor(widgetName) {
    this.widgetName = widgetName;
  }

  render(placeholder, name, id, initialState) {
    const widgetName = this.widgetName;
    constructor(widgetName, { name, id, initialState });

    $(placeholder).replaceWith(
      `<p name="${name}" id="${id}">${widgetName}</p>`,
    );
    return {
      setState(state) {
        setState(widgetName, state);
      },
      getState() {
        getState(widgetName);
        return `state: ${widgetName} - ${name}`;
      },
      getValue() {
        getValue(widgetName);
        return `value: ${widgetName} - ${name}`;
      },
      focus() {
        focus(widgetName);
      },
      idForLabel: id,
    };
  }
}

describe('telepath: wagtail.blocks.StreamBlock', () => {
  let boundBlock;

  beforeEach(() => {
    // Create mocks for callbacks
    constructor = jest.fn();
    setState = jest.fn();
    getState = jest.fn();
    getValue = jest.fn();
    focus = jest.fn();

    // Define a test block
    const blockDef = new StreamBlockDefinition(
      '',
      [
        [
          '',
          [
            new FieldBlockDefinition(
              'test_block_a',
              new DummyWidgetDefinition('Block A widget'),
              {
                label: 'Test Block A',
                required: true,
                icon: 'placeholder',
                classname: 'w-field w-field--char_field w-field--text_input',
                attrs: {
                  'data-controller': 'w-custom',
                  'data-action': 'click->w-custom#doSomething',
                },
              },
            ),
            new FieldBlockDefinition(
              'test_block_b',
              new DummyWidgetDefinition('Block B widget'),
              {
                label: 'Test Block B',
                required: true,
                icon: 'pilcrow',
                classname:
                  'w-field w-field--char_field w-field--admin_auto_height_text_input',
                attrs: {
                  'data-controller': 'w-other',
                  'data-action': 'click->w-other#doSomethingElse',
                },
              },
            ),
          ],
        ],
      ],
      {
        test_block_a: 'Block A options',
        test_block_b: 'Block B options',
      },
      {
        label: '',
        required: true,
        icon: 'placeholder',
        classname: null,
        helpText: 'use <strong>plenty</strong> of these',
        helpIcon: '<svg></svg>',
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    // Render it
    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
  });

  test('it renders correctly', () => {
    expect(document.body.innerHTML).toMatchSnapshot();
  });

  test('it renders menus on opening', () => {
    boundBlock.inserters[1].open();
    expect(document.body.innerHTML).toMatchSnapshot();
  });

  test('Widget constructors are called with correct parameters', () => {
    expect(constructor.mock.calls.length).toBe(2);

    expect(constructor.mock.calls[0][0]).toBe('Block A widget');
    expect(constructor.mock.calls[0][1]).toEqual({
      name: 'the-prefix-0-value',
      id: 'the-prefix-0-value',
      initialState: 'First value',
    });

    expect(constructor.mock.calls[1][0]).toBe('Block B widget');
    expect(constructor.mock.calls[1][1]).toEqual({
      name: 'the-prefix-1-value',
      id: 'the-prefix-1-value',
      initialState: 'Second value',
    });
  });

  test('getValue() calls getValue() on widget for both values', () => {
    const value = boundBlock.getValue();
    expect(getValue.mock.calls.length).toBe(2);
    expect(value).toEqual([
      {
        id: '1',
        type: 'test_block_a',
        value: 'value: Block A widget - the-prefix-0-value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'value: Block B widget - the-prefix-1-value',
      },
    ]);
  });

  test('getState() calls getState() on all widgets', () => {
    const state = boundBlock.getState();
    expect(getState.mock.calls.length).toBe(2);
    expect(state).toEqual([
      {
        id: '1',
        type: 'test_block_a',
        value: 'state: Block A widget - the-prefix-0-value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'state: Block B widget - the-prefix-1-value',
      },
    ]);
  });

  test('setState() creates new widgets', () => {
    boundBlock.setState([
      {
        id: '1',
        type: 'test_block_a',
        value: 'Changed first value',
      },
      {
        id: '3',
        type: 'test_block_b',
        value: 'Third value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Changed second value',
      },
    ]);

    // Includes the two initial calls, plus the three new ones
    expect(constructor.mock.calls.length).toBe(5);

    expect(constructor.mock.calls[2][0]).toBe('Block A widget');
    expect(constructor.mock.calls[2][1]).toEqual({
      name: 'the-prefix-0-value',
      id: 'the-prefix-0-value',
      initialState: 'Changed first value',
    });

    expect(constructor.mock.calls[3][0]).toBe('Block B widget');
    expect(constructor.mock.calls[3][1]).toEqual({
      name: 'the-prefix-1-value',
      id: 'the-prefix-1-value',
      initialState: 'Third value',
    });

    expect(constructor.mock.calls[4][0]).toBe('Block B widget');
    expect(constructor.mock.calls[4][1]).toEqual({
      name: 'the-prefix-2-value',
      id: 'the-prefix-2-value',
      initialState: 'Changed second value',
    });

    // Let's get the state now to make sure the initial widgets are gone
    const state = boundBlock.getState();
    expect(getState.mock.calls.length).toBe(3);
    expect(state).toEqual([
      {
        id: '1',
        type: 'test_block_a',
        value: 'state: Block A widget - the-prefix-0-value',
      },
      {
        id: '3',
        type: 'test_block_b',
        value: 'state: Block B widget - the-prefix-1-value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'state: Block B widget - the-prefix-2-value',
      },
    ]);
  });

  test('focus() calls focus() on first widget', () => {
    boundBlock.focus();
    expect(focus.mock.calls.length).toBe(1);
    expect(focus.mock.calls[0][0]).toBe('Block A widget');
  });

  test('blocks can be reordered upward', () => {
    boundBlock.moveBlock(1, 0);
    expect(document.body.innerHTML).toMatchSnapshot();
  });

  test('blocks can be reordered downward', () => {
    boundBlock.moveBlock(0, 1);
    expect(document.body.innerHTML).toMatchSnapshot();
  });

  test('blocks can be duplicated', () => {
    boundBlock.duplicateBlock(1);

    expect(constructor.mock.calls.length).toBe(3);

    expect(constructor.mock.calls[2][0]).toBe('Block B widget');
    expect(constructor.mock.calls[2][1]).toEqual({
      name: 'the-prefix-2-value',
      id: 'the-prefix-2-value',
      // new block gets state from the one being duplicated
      initialState: 'state: Block B widget - the-prefix-1-value',
    });

    expect(document.body.innerHTML).toMatchSnapshot();
  });

  test('blocks can be split', () => {
    boundBlock.splitBlock(0, 'first', 'value');

    expect(setState.mock.calls.length).toBe(1);
    expect(constructor.mock.calls[0][0]).toBe('Block A widget');
    expect(setState.mock.calls[0][1]).toBe('first');

    expect(constructor.mock.calls.length).toBe(3);

    expect(constructor.mock.calls[2][0]).toBe('Block A widget');
    expect(constructor.mock.calls[2][1]).toEqual({
      name: 'the-prefix-2-value',
      id: 'the-prefix-2-value',
      initialState: 'value',
    });
  });

  test('setError renders error messages', () => {
    boundBlock.setError({
      messages: [
        /* non-block error */
        'At least three blocks are required',
      ],
      blockErrors: {
        /* block error */
        1: { messages: ['Not as good as the first one.'] },
      },
    });
    expect(document.body.innerHTML).toMatchSnapshot();
  });
});

describe('telepath: wagtail.blocks.StreamBlock with nested stream block', () => {
  let boundBlock;

  beforeEach(() => {
    // Define a test block - StreamBlock[StreamBlock[FieldBlock]]
    const innerStreamDef = new StreamBlockDefinition(
      'inner_stream',
      [
        [
          '',
          [
            new FieldBlockDefinition(
              'test_block_a',
              new DummyWidgetDefinition('Block A Widget'),
              {
                label: 'Test Block A',
                required: false,
                icon: 'pilcrow',
                classname:
                  'w-field w-field--char_field w-field--admin_auto_height_text_input',
              },
            ),
          ],
        ],
      ],
      {},
      {
        label: 'Inner Stream',
        required: false,
        icon: 'placeholder',
        classname: null,
        helpText: '',
        helpIcon: '',
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    const blockDef = new StreamBlockDefinition(
      '',
      [['', [innerStreamDef]]],
      {},
      {
        label: '',
        required: true,
        icon: 'placeholder',
        classname: null,
        helpText: 'use <strong>plenty</strong> of these',
        helpIcon: '<svg></svg>',
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    // Render it
    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        type: 'inner_stream',
        value: [{ type: 'test_block_a', value: 'hello', id: 'inner-block-1' }],
        id: 'nested-stream-1',
      },
    ]);
  });

  test('duplicateBlock does not duplicate block ids', () => {
    boundBlock.children[0].duplicate();
    const duplicatedStreamChild = boundBlock.children[1];
    const originalStreamChild = boundBlock.children[0];

    // Test the outermost stream child
    expect(duplicatedStreamChild).not.toHaveSameBlockIdAs(originalStreamChild);

    // Test the nested child
    expect(duplicatedStreamChild.block.children[0]).not.toHaveSameBlockIdAs(
      originalStreamChild.block.children[0],
    );
  });
});

describe('telepath: wagtail.blocks.StreamBlock with labels that need escaping', () => {
  let boundBlock;

  beforeEach(() => {
    // Create mocks for callbacks
    constructor = jest.fn();
    setState = jest.fn();
    getState = jest.fn();
    getValue = jest.fn();
    focus = jest.fn();

    // Define a test block
    const blockDef = new StreamBlockDefinition(
      '',
      [
        [
          '',
          [
            new FieldBlockDefinition(
              'test_block_a',
              new DummyWidgetDefinition('Block A widget'),
              {
                label: 'Test Block <A>',
                required: true,
                icon: 'placeholder',
                classname: 'w-field w-field--char_field w-field--text_input',
              },
            ),
            new FieldBlockDefinition(
              'test_block_b',
              new DummyWidgetDefinition('Block B widget'),
              {
                label: 'Test Block <B>',
                required: true,
                icon: 'pilcrow',
                classname:
                  'w-field w-field--char_field w-field--admin_auto_height_text_input',
              },
            ),
          ],
        ],
      ],
      {
        test_block_a: 'Block A options',
        test_block_b: 'Block B options',
      },
      {
        label: '',
        required: true,
        icon: 'placeholder',
        classname: null,
        helpText: 'use <strong>plenty</strong> of these',
        helpIcon: '<svg></svg>',
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    // Render it
    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
  });

  test('it renders correctly', () => {
    boundBlock.inserters[0].open();
    const listbox = document.querySelector('[role="listbox"]');
    expect(listbox.innerHTML).toMatchSnapshot();
  });
});

describe('telepath: wagtail.blocks.StreamBlock with maxNum set', () => {
  // Define a test block
  const blockDef = new StreamBlockDefinition(
    '',
    [
      [
        '',
        [
          new FieldBlockDefinition(
            'test_block_a',
            new DummyWidgetDefinition('Block A widget'),
            {
              label: 'Test Block <A>',
              required: true,
              icon: 'placeholder',
              classname: 'w-field w-field--char_field w-field--text_input',
            },
          ),
          new FieldBlockDefinition(
            'test_block_b',
            new DummyWidgetDefinition('Block B widget'),
            {
              label: 'Test Block <B>',
              required: true,
              icon: 'pilcrow',
              classname:
                'w-field w-field--char_field w-field--admin_auto_height_text_input',
            },
          ),
        ],
      ],
    ],
    {
      test_block_a: 'Block A options',
      test_block_b: 'Block B options',
    },
    {
      label: '',
      required: true,
      icon: 'placeholder',
      classname: null,
      helpText: 'use <strong>plenty</strong> of these',
      helpIcon: '<svg></svg>',
      maxNum: 3,
      minNum: null,
      blockCounts: {},
    },
  );

  const assertCanAddBlock = () => {
    // Test duplicate button
    // querySelector always returns the first element it sees so this only checks the first block
    expect(
      document
        .querySelector('button[title="Duplicate"]')
        .getAttribute('disabled'),
    ).toBe(null);

    // Test menu
    expect(
      document
        .querySelector('button[title="Insert a block"]')
        .getAttribute('disabled'),
    ).toBe(null);
  };

  const assertShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical').innerHTML).toBe(
      'The maximum number of items is 3',
    );
  };

  const assertNotShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical')).toBe(null);
  };

  test('test no error message when at limit', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_b',
        value: 'Third value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertNotShowingErrorMessage();
  });

  test('initialising over maxNum shows error message', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_b',
        value: 'Third value',
      },
      {
        id: '4',
        type: 'test_block_b',
        value: 'Fourth value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertShowingErrorMessage();
  });

  test('addSibling capability works', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
    const addSibling =
      boundBlock.children[0].block.parentCapabilities.get('addSibling');
    expect(addSibling.getBlockMax('test_block_a')).toBeUndefined();
    expect(addSibling.getBlockMax()).toEqual(3);
    expect(addSibling.getBlockCount()).toEqual(2);
    addSibling.fn({ type: 'test_block_a' });
    expect(boundBlock.children.length).toEqual(3);
    expect(boundBlock.children[1].type).toEqual('test_block_a');
  });

  test('insert at limit triggers error', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_b',
        value: 'Third value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertNotShowingErrorMessage();

    boundBlock.insert(
      {
        id: '4',
        type: 'test_block_b',
        value: 'Fourth value',
      },
      2,
    );

    assertCanAddBlock();
    assertShowingErrorMessage();
  });

  test('delete removes error mesage', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_b',
        value: 'Third value',
      },
      {
        id: '4',
        type: 'test_block_b',
        value: 'Fourth value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertShowingErrorMessage();

    boundBlock.deleteBlock(2);

    assertCanAddBlock();
    assertNotShowingErrorMessage();
  });
});

describe('telepath: wagtail.blocks.StreamBlock with minNum set', () => {
  // Define a test block
  const blockDef = new StreamBlockDefinition(
    '',
    [
      [
        '',
        [
          new FieldBlockDefinition(
            'test_block_a',
            new DummyWidgetDefinition('Block A widget'),
            {
              label: 'Test Block <A>',
              required: true,
              icon: 'placeholder',
              classname: 'w-field w-field--char_field w-field--text_input',
            },
          ),
          new FieldBlockDefinition(
            'test_block_b',
            new DummyWidgetDefinition('Block B widget'),
            {
              label: 'Test Block <B>',
              required: true,
              icon: 'pilcrow',
              classname:
                'w-field w-field--char_field w-field--admin_auto_height_text_input',
            },
          ),
        ],
      ],
    ],
    {
      test_block_a: 'Block A options',
      test_block_b: 'Block B options',
    },
    {
      label: '',
      required: true,
      icon: 'placeholder',
      classname: null,
      helpText: 'use <strong>plenty</strong> of these',
      helpIcon: '<svg></svg>',
      maxNum: null,
      minNum: 2,
      blockCounts: {},
    },
  );

  const assertShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical').innerHTML).toBe(
      'The minimum number of items is 2',
    );
  };

  const assertNotShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical')).toBe(null);
  };

  test('test no error message when at lower limit', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertNotShowingErrorMessage();
  });

  test('initialising under minNum shows error message', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertShowingErrorMessage();
  });

  test('inserting to reach lower limit removes error', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertShowingErrorMessage();

    boundBlock.insert(
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      1,
    );

    assertNotShowingErrorMessage();
  });

  test('deleting to under lower limit shows error mesage', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertNotShowingErrorMessage();

    boundBlock.deleteBlock(1);

    assertShowingErrorMessage();
  });
});

describe('telepath: wagtail.blocks.StreamBlock with blockCounts.max_num set', () => {
  // Define a test block
  const blockDef = new StreamBlockDefinition(
    '',
    [
      [
        '',
        [
          new FieldBlockDefinition(
            'test_block_a',
            new DummyWidgetDefinition('Block A widget'),
            {
              label: 'Test Block <A>',
              required: true,
              icon: 'placeholder',
              classname: 'w-field w-field--char_field w-field--text_input',
            },
          ),
          new FieldBlockDefinition(
            'test_block_b',
            new DummyWidgetDefinition('Block B widget'),
            {
              label: 'Test Block <B>',
              required: true,
              icon: 'pilcrow',
              classname:
                'w-field w-field--char_field w-field--admin_auto_height_text_input',
            },
          ),
        ],
      ],
    ],
    {
      test_block_a: 'Block A options',
      test_block_b: 'Block B options',
    },
    {
      label: '',
      required: true,
      icon: 'placeholder',
      classname: null,
      helpText: 'use <strong>plenty</strong> of these',
      helpIcon: '<svg></svg>',
      maxNum: null,
      minNum: null,
      blockCounts: {
        test_block_a: {
          max_num: 2,
        },
      },
    },
  );

  const assertCanAddBlock = () => {
    // Test duplicate button
    // querySelector always returns the first element it sees so this only checks the first block
    expect(
      document
        .querySelector('button[title="Duplicate"]')
        .getAttribute('disabled'),
    ).toBe(null);

    // Test menu item
    expect(document.querySelector('[role="listbox"]').innerHTML).toContain(
      'Test Block &lt;A&gt;',
    );
  };

  const assertShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical').innerHTML).toBe(
      'Test Block &lt;A&gt;: The maximum number of items is 2',
    );
  };

  const assertNotShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical')).toBe(null);
  };

  test('addSibling capability works', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
    assertNotShowingErrorMessage();
    const addSibling =
      boundBlock.children[0].block.parentCapabilities.get('addSibling');
    expect(addSibling.getBlockMax('test_block_a')).toEqual(2);
    expect(addSibling.getBlockCount('test_block_a')).toEqual(1);
    addSibling.fn({ type: 'test_block_a' });
    expect(boundBlock.children.length).toEqual(3);
    expect(boundBlock.children[1].type).toEqual('test_block_a');
    assertNotShowingErrorMessage();
  });

  test('single instance allows creation of new block and duplication', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertNotShowingErrorMessage();
  });

  test('initialising at max_num retains ability to add new block of that type', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_a',
        value: 'Third value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertNotShowingErrorMessage();
  });

  test('insert retains ability to add new block', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertNotShowingErrorMessage();

    boundBlock.insert(
      {
        id: '3',
        type: 'test_block_a',
        value: 'Third value',
      },
      2,
    );

    assertCanAddBlock();
    assertNotShowingErrorMessage();

    boundBlock.insert(
      {
        id: '4',
        type: 'test_block_a',
        value: 'Fourth value',
      },
      2,
    );

    assertCanAddBlock();
    assertShowingErrorMessage();
  });

  test('delete removes error message and does not change availability of new block', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_a',
        value: 'Third value',
      },
      {
        id: '4',
        type: 'test_block_a',
        value: 'Fourth value',
      },
    ]);
    boundBlock.inserters[0].open();

    assertCanAddBlock();
    assertShowingErrorMessage();

    boundBlock.deleteBlock(2);

    assertCanAddBlock();
    assertNotShowingErrorMessage();
  });
});

describe('telepath: wagtail.blocks.StreamBlock with blockCounts.min_num set', () => {
  // Define a test block
  const blockDef = new StreamBlockDefinition(
    '',
    [
      [
        '',
        [
          new FieldBlockDefinition(
            'test_block_a',
            new DummyWidgetDefinition('Block A widget'),
            {
              label: 'Test Block <A>',
              required: true,
              icon: 'placeholder',
              classname: 'w-field w-field--char_field w-field--text_input',
            },
          ),
          new FieldBlockDefinition(
            'test_block_b',
            new DummyWidgetDefinition('Block B widget'),
            {
              label: 'Test Block <B>',
              required: true,
              icon: 'pilcrow',
              classname:
                'w-field w-field--char_field w-field--admin_auto_height_text_input',
            },
          ),
        ],
      ],
    ],
    {
      test_block_a: 'Block A options',
      test_block_b: 'Block B options',
    },
    {
      label: '',
      required: true,
      icon: 'placeholder',
      classname: null,
      helpText: 'use <strong>plenty</strong> of these',
      helpIcon: '<svg></svg>',
      maxNum: null,
      minNum: null,
      blockCounts: {
        test_block_a: {
          min_num: 2,
        },
      },
    },
  );

  const assertShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical').innerHTML).toBe(
      'Test Block &lt;A&gt;: The minimum number of items is 2',
    );
  };

  const assertNotShowingErrorMessage = () => {
    expect(document.querySelector('p.help-block.help-critical')).toBe(null);
  };

  test('inserting block to get count above min_num removes error mesage', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
    ]);

    assertShowingErrorMessage();

    boundBlock.insert(
      {
        id: '3',
        type: 'test_block_a',
        value: 'Third value',
      },
      2,
    );

    assertNotShowingErrorMessage();
  });

  test('deleting block to get count below min_num shows error message', () => {
    document.body.innerHTML = '<div id="placeholder"></div>';
    const boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        id: '1',
        type: 'test_block_a',
        value: 'First value',
      },
      {
        id: '2',
        type: 'test_block_b',
        value: 'Second value',
      },
      {
        id: '3',
        type: 'test_block_a',
        value: 'Third value',
      },
    ]);

    assertNotShowingErrorMessage();

    boundBlock.deleteBlock(2);

    assertShowingErrorMessage();
  });
});

describe('telepath: wagtail.blocks.StreamBlock with unique block type', () => {
  let boundBlock;

  beforeEach(() => {
    // Create mocks for callbacks
    constructor = jest.fn();
    setState = jest.fn();
    getState = jest.fn();
    getValue = jest.fn();
    focus = jest.fn();

    // Define a test block
    const blockDef = new StreamBlockDefinition(
      '',
      [
        [
          '',
          [
            new FieldBlockDefinition(
              'test_block_a',
              new DummyWidgetDefinition('Block A widget'),
              {
                label: 'Test Block A',
                required: true,
                icon: 'placeholder',
                classname: 'w-field w-field--char_field w-field--text_input',
              },
            ),
          ],
        ],
      ],
      {
        test_block_a: 'Block A options',
      },
      {
        label: '',
        required: true,
        icon: 'placeholder',
        classname: null,
        helpText: 'use <strong>plenty</strong> of this',
        helpIcon: '<svg></svg>',
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    // Render it
    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', []);
  });

  test('it renders correctly without combobox', () => {
    expect(document.body.innerHTML).toMatchSnapshot();
    expect(document.querySelector('[role="listbox"]')).toBe(null);
    expect(boundBlock.children.length).toEqual(0);
  });

  test('it can add block', () => {
    boundBlock.inserters[0].addButton.click();

    expect(document.body.innerHTML).toMatchSnapshot();
    expect(boundBlock.children.length).toEqual(1);
    expect(boundBlock.children[0].type).toEqual('test_block_a');
  });
});

describe('telepath: wagtail.blocks.StreamBlock with StructBlock child', () => {
  let boundBlock;

  beforeEach(() => {
    // Create mocks for callbacks
    constructor = jest.fn();
    setState = jest.fn();
    getState = jest.fn();
    getValue = jest.fn();
    focus = jest.fn();

    // Define a test block
    const blockDef = new StreamBlockDefinition(
      '',
      [
        [
          '',
          [
            new StructBlockDefinition(
              'heading_block',
              [
                new FieldBlockDefinition(
                  'heading_text',
                  new DummyWidgetDefinition('Heading widget'),
                  {
                    label: 'Heading text',
                    required: true,
                    icon: 'placeholder',
                    classname:
                      'w-field w-field--char_field w-field--text_input',
                    attrs: {
                      'data-controller': 'w-custom',
                      'data-action': 'click->w-custom#doSomething',
                    },
                  },
                ),
                new FieldBlockDefinition(
                  'size',
                  new DummyWidgetDefinition('Size widget'),
                  {
                    label: 'Size',
                    required: false,
                    icon: 'placeholder',
                    classname: 'w-field w-field--choice_field w-field--select',
                    attrs: {
                      'data-controller': 'w-other',
                      'data-action': 'click->w-other#doSomethingElse',
                    },
                  },
                ),
              ],
              {
                label: 'Heading block',
                required: false,
                icon: 'title',
                classname: 'struct-block',
                helpText: 'use <strong>lots</strong> of these',
                helpIcon: '<svg></svg>',
                formLayout: new BlockGroupDefinition({
                  children: [
                    ['heading_text', 'heading_text'],
                    ['size', 'size'],
                  ],
                  settings: [],
                }),
              },
            ),
          ],
        ],
      ],
      {
        heading_block: 'Heading block options',
      },
      {
        label: '',
        required: true,
        icon: 'placeholder',
        classname: null,
        helpText: 'use <strong>plenty</strong> of this',
        helpIcon: '<svg></svg>',
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    // Render it
    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', []);
  });

  test('it renders the added child with a single collapsible panel', () => {
    boundBlock.inserters[0].addButton.click();

    expect(document.body.innerHTML).toMatchSnapshot();
    expect(boundBlock.children.length).toEqual(1);
    expect(boundBlock.children[0].type).toEqual('heading_block');
    expect(document.querySelectorAll('[data-panel-toggle]').length).toBe(1);
  });
});

describe('telepath: wagtail.blocks.StreamBlock copy action', () => {
  let boundBlock;
  let messages;
  let messageListener;

  beforeEach(() => {
    window.localStorage.clear();
    messages = [];
    messageListener = (event) => {
      messages.push(event.detail);
    };
    document.addEventListener('w-messages:add', messageListener);

    const duplicatedDraftailJson = JSON.stringify({
      blocks: [{ key: 'b1', text: 'Copied text', type: 'unstyled' }],
      entityMap: {},
    });
    const chooserState = { id: 42, title: 'Hero image' };

    const cardDef = new StructBlockDefinition(
      'card',
      [
        new FieldBlockDefinition(
          'body',
          {
            render(placeholder, name, id) {
              $(placeholder).replaceWith(`<p name="${name}" id="${id}"></p>`);
              return {
                setState: jest.fn(),
                getState: () => ({ liveEditorState: true }),
                getDuplicatedState: () => duplicatedDraftailJson,
                getValue: () => duplicatedDraftailJson,
                focus: jest.fn(),
                idForLabel: id,
              };
            },
          },
          { label: 'Body', required: false, icon: 'doc-full', classname: '' },
        ),
        new FieldBlockDefinition(
          'image',
          {
            render(placeholder, name, id) {
              $(placeholder).replaceWith(`<p name="${name}" id="${id}"></p>`);
              return {
                setState: jest.fn(),
                getState: () => chooserState,
                getDuplicatedState: () => chooserState,
                getValue: () => 42,
                focus: jest.fn(),
                idForLabel: id,
              };
            },
          },
          { label: 'Image', required: false, icon: 'image', classname: '' },
        ),
      ],
      {
        label: 'Card',
        required: false,
        icon: 'placeholder',
        classname: '',
        description: '',
        blockDefId: 'blockdef-99',
        isPreviewable: false,
        collapsed: false,
        attrs: {},
        formLayout: new BlockGroupDefinition({
          icon: 'placeholder',
          classname: '',
          attrs: {},
          children: [
            ['body', 'body'],
            ['image', 'image'],
          ],
          settings: [],
          heading: 'Card',
          cleanName: 'card',
        }),
      },
    );

    const blockDef = new StreamBlockDefinition(
      '',
      [['', [cardDef]]],
      { card: {} },
      {
        label: '',
        required: false,
        icon: 'placeholder',
        classname: null,
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', [
      {
        type: 'card',
        id: 'original-block-id',
        value: { body: duplicatedDraftailJson, image: chooserState },
      },
    ]);
  });

  afterEach(() => {
    document.removeEventListener('w-messages:add', messageListener);
    window.localStorage.clear();
  });

  test('renders Copy button alongside Duplicate with accessible label', () => {
    const copyButton = document.querySelector(
      '[data-streamfield-action="COPY"]',
    );
    expect(copyButton).not.toBeNull();
    expect(copyButton.getAttribute('title')).toBe('Copy');
    expect(copyButton.getAttribute('aria-label')).toBe('Copy');

    const duplicateButton = document.querySelector(
      '[data-streamfield-action="DUPLICATE"]',
    );
    expect(duplicateButton).not.toBeNull();
  });

  test('clicking Copy writes getDuplicatedState payload without original id or blockDefId', () => {
    const child = boundBlock.children[0];
    const toggleButton = child.toggleElement;
    const initialExpanded = toggleButton.getAttribute('aria-expanded');
    const getDuplicatedSpy = jest.spyOn(child, 'getDuplicatedState');
    const getStateSpy = jest.spyOn(child, 'getState');

    const copyButton = document.querySelector(
      '[data-streamfield-action="COPY"]',
    );
    copyButton.click();

    expect(getDuplicatedSpy).toHaveBeenCalledTimes(1);
    expect(getStateSpy).not.toHaveBeenCalled();
    expect(toggleButton.getAttribute('aria-expanded')).toBe(initialExpanded);

    const stored = readStreamClipboard();
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;

    expect(stored.data.format).toBe(STREAMFIELD_CLIPBOARD_FORMAT);
    expect(stored.data.version).toBe(STREAMFIELD_CLIPBOARD_VERSION);
    expect(stored.data.type).toBe('card');
    expect(stored.data).not.toHaveProperty('id');
    expect(stored.data).not.toHaveProperty('blockDefId');
    expect(stored.data.value).toEqual({
      body: JSON.stringify({
        blocks: [{ key: 'b1', text: 'Copied text', type: 'unstyled' }],
        entityMap: {},
      }),
      image: { id: 42, title: 'Hero image' },
    });
    expect(child.id).toBe('original-block-id');
    expect(messages).toEqual([
      { clear: false, text: 'Block copied.', type: 'success' },
    ]);
  });

  test('reports error and no success notification when storage fails', () => {
    const setItemSpy = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

    try {
      const result = boundBlock.copyBlock(0);
      expect(result.ok).toBe(false);
      expect(result.error).toBe('storage_write_failed');
      expect(messages).toEqual([
        {
          clear: false,
          text: 'Could not copy block to clipboard.',
          type: 'error',
        },
      ]);
      expect(
        window.localStorage.getItem(STREAMFIELD_CLIPBOARD_STORAGE_KEY),
      ).toBeNull();
    } finally {
      setItemSpy.mockRestore();
    }
  });

  test('reports error without leaking internal details when serialization throws', () => {
    jest
      .spyOn(boundBlock.children[0], 'getDuplicatedState')
      .mockImplementation(() => {
        throw new Error('secret internal stack detail');
      });

    const result = boundBlock.copyBlock(0);
    expect(result.ok).toBe(false);
    expect(result.error).toBe('serialization_error');
    expect(messages).toEqual([
      { clear: false, text: 'Could not copy block.', type: 'error' },
    ]);
    expect(messages[0].text).not.toContain('secret internal stack detail');
  });

  test('existing Duplicate action still works alongside Copy', () => {
    const duplicateButton = document.querySelector(
      '[data-streamfield-action="DUPLICATE"]',
    );
    expect(boundBlock.children.length).toBe(1);
    duplicateButton.click();
    expect(boundBlock.children.length).toBe(2);
  });
});

describe('telepath: wagtail.blocks.StreamBlock paste action', () => {
  let boundBlock;
  let messages;
  let messageListener;
  let focusSpy;
  let setStateSpy;
  let renderInitialStates;
  let uuidCounter;

  beforeEach(() => {
    window.localStorage.clear();
    messages = [];
    messageListener = (event) => {
      messages.push(event.detail);
    };
    document.addEventListener('w-messages:add', messageListener);

    focusSpy = jest.fn();
    setStateSpy = jest.fn();
    renderInitialStates = [];
    uuidCounter = 0;
    uuidSpy.mockImplementation(() => {
      uuidCounter += 1;
      return `pasted-uuid-${uuidCounter}`;
    });

    const draftailJson = JSON.stringify({
      blocks: [{ key: 'd1', text: 'Draftail text', type: 'unstyled' }],
      entityMap: {},
    });

    const makeLeafDef = (name, icon = 'placeholder') =>
      new FieldBlockDefinition(
        name,
        {
          render(placeholder, prefix, id, initialState) {
            renderInitialStates.push({ name, id, initialState });
            $(placeholder).replaceWith(`<p name="${prefix}" id="${id}"></p>`);
            return {
              setState: setStateSpy,
              getState: () => initialState,
              getDuplicatedState: () => initialState,
              getValue: () => initialState,
              focus: focusSpy,
              idForLabel: id,
            };
          },
        },
        { label: name, required: false, icon, classname: '' },
      );

    const cardDef = new StructBlockDefinition(
      'card',
      [
        makeLeafDef('title'),
        makeLeafDef('body', 'doc-full'),
        makeLeafDef('image', 'image'),
        makeLeafDef('document', 'doc-empty'),
        makeLeafDef('page', 'link'),
        makeLeafDef('snippet', 'snippet'),
        new ListBlockDefinition('items', makeLeafDef('item'), '', {
          label: 'Items',
          icon: 'list-ul',
          classname: '',
        }),
        new StreamBlockDefinition(
          'nested',
          [['', [makeLeafDef('note')]]],
          { note: '' },
          {
            label: 'Nested',
            icon: 'placeholder',
            classname: '',
            maxNum: null,
            minNum: null,
            blockCounts: {},
          },
        ),
      ],
      {
        label: 'Card',
        required: false,
        icon: 'placeholder',
        classname: '',
        description: '',
        blockDefId: 'blockdef-card',
        isPreviewable: false,
        collapsed: false,
        attrs: {},
        formLayout: new BlockGroupDefinition({
          icon: 'placeholder',
          classname: '',
          attrs: {},
          children: [
            ['title', 'title'],
            ['body', 'body'],
            ['image', 'image'],
            ['document', 'document'],
            ['page', 'page'],
            ['snippet', 'snippet'],
            ['items', 'items'],
            ['nested', 'nested'],
          ],
          settings: [],
          heading: 'Card',
          cleanName: 'card',
        }),
      },
    );

    const blockDef = new StreamBlockDefinition(
      '',
      [['', [makeLeafDef('heading'), cardDef]]],
      { heading: '', card: { items: [], nested: [] } },
      {
        label: '',
        required: false,
        icon: 'placeholder',
        classname: null,
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    document.body.innerHTML = '<div id="placeholder"></div>';
    boundBlock = blockDef.render($('#placeholder'), 'the-prefix', []);
    renderInitialStates = [];
    focusSpy.mockClear();
    setStateSpy.mockClear();
    boundBlock.draftailSample = draftailJson;
  });

  afterEach(() => {
    document.removeEventListener('w-messages:add', messageListener);
    window.localStorage.clear();
    uuidSpy.mockReturnValue('fake-uuid-v4-value');
  });

  test('fails gracefully with empty clipboard and does not show Paste button', () => {
    boundBlock.inserters[0].renderMenu();
    expect(
      boundBlock.inserters[0].combobox.querySelector(
        '[data-streamfield-action="PASTE"]',
      ),
    ).toBeNull();

    const result = boundBlock.pasteBlock(0);
    expect(result).toMatchObject({ ok: false, error: 'empty' });
    expect(boundBlock.children.length).toBe(0);
    expect(messages).toEqual([
      { clear: false, text: 'Clipboard is empty.', type: 'error' },
    ]);
  });

  test('fails gracefully for expired, malformed, unsupported version, and incompatible payloads', () => {
    const expired = createStreamClipboardPayload({
      type: 'heading',
      value: 'Old',
      now: 1000,
      ttlMs: 10,
    });
    writeStreamClipboard(expired.data);
    expect(boundBlock.pasteBlock(0)).toMatchObject({
      ok: false,
      error: 'expired',
    });

    window.localStorage.setItem(STREAMFIELD_CLIPBOARD_STORAGE_KEY, '{bad');
    expect(boundBlock.pasteBlock(0)).toMatchObject({
      ok: false,
      error: 'malformed_json',
    });

    window.localStorage.setItem(
      STREAMFIELD_CLIPBOARD_STORAGE_KEY,
      JSON.stringify({
        format: STREAMFIELD_CLIPBOARD_FORMAT,
        version: 99,
        kind: 'stream',
        type: 'heading',
        value: 'x',
        collapsed: false,
        copiedAt: Date.now(),
        expiresAt: Date.now() + 10000,
      }),
    );
    expect(boundBlock.pasteBlock(0)).toMatchObject({
      ok: false,
      error: 'unsupported_version',
    });

    const wrongType = createStreamClipboardPayload({
      type: 'unknown_type',
      value: 'x',
    });
    writeStreamClipboard(wrongType.data);
    expect(boundBlock.pasteBlock(0)).toMatchObject({
      ok: false,
      error: 'incompatible_block_type',
    });

    const badStruct = createStreamClipboardPayload({
      type: 'card',
      value: { title: 'ok', extra_field: 'nope' },
    });
    writeStreamClipboard(badStruct.data);
    expect(boundBlock.pasteBlock(0)).toMatchObject({
      ok: false,
      error: 'incompatible_block_type',
    });

    expect(boundBlock.children.length).toBe(0);
    expect(
      messages.every(
        (message) => message.clear === false && message.type === 'error',
      ),
    ).toBe(true);
  });

  test('pastes nested StructBlock, ListBlock, StreamBlock, Draftail, and preserves chooser IDs with fresh sequence IDs', () => {
    const payload = createStreamClipboardPayload({
      type: 'card',
      value: {
        title: 'Hello',
        body: boundBlock.draftailSample,
        image: { id: 101, title: 'Img' },
        document: { id: 202, title: 'Doc' },
        page: { id: 303, title: 'Page' },
        snippet: { id: 404, title: 'Snippet' },
        items: [{ id: 'old-list-1', value: 'Item A' }],
        nested: [{ type: 'note', id: 'old-stream-1', value: 'Note 1' }],
      },
    });
    writeStreamClipboard(payload.data);

    boundBlock.inserters[0].renderMenu();
    const pasteButton = boundBlock.inserters[0].combobox.querySelector(
      '[data-streamfield-action="PASTE"]',
    );
    expect(pasteButton).not.toBeNull();

    const first = boundBlock.pasteBlock(0);
    expect(first.ok).toBe(true);
    const second = boundBlock.pasteBlock(1);
    expect(second.ok).toBe(true);

    // Must insert via render(), never setState()
    expect(setStateSpy).not.toHaveBeenCalled();
    expect(focusSpy).toHaveBeenCalled();

    const firstState = boundBlock.children[0].getState();
    const secondState = boundBlock.children[1].getState();

    // Unique IDs across repeated paste
    expect(firstState.id).not.toBe('old-root');
    expect(firstState.id).not.toBe(secondState.id);
    expect(firstState.value.items[0].id).not.toBe('old-list-1');
    expect(firstState.value.items[0].id).not.toBe(
      secondState.value.items[0].id,
    );
    expect(firstState.value.nested[0].id).not.toBe('old-stream-1');
    expect(firstState.value.nested[0].id).not.toBe(
      secondState.value.nested[0].id,
    );

    // Draftail JSON & chooser foreign-key IDs preserved
    expect(firstState.value.body).toBe(boundBlock.draftailSample);
    expect(firstState.value.image).toEqual({ id: 101, title: 'Img' });
    expect(firstState.value.document).toEqual({ id: 202, title: 'Doc' });
    expect(firstState.value.page).toEqual({ id: 303, title: 'Page' });
    expect(firstState.value.snippet).toEqual({ id: 404, title: 'Snippet' });
    expect(messages).toContainEqual({
      clear: false,
      text: 'Block pasted.',
      type: 'success',
    });
  });

  test('renders Paste action alongside single-block-type add button only when clipboard is valid', () => {
    const singleDef = new StreamBlockDefinition(
      '',
      [
        [
          '',
          [
            new FieldBlockDefinition(
              'only_block',
              {
                render(placeholder, prefix, id, initialState) {
                  $(placeholder).replaceWith(
                    `<p name="${prefix}" id="${id}"></p>`,
                  );
                  return {
                    setState: jest.fn(),
                    getState: () => initialState,
                    getDuplicatedState: () => initialState,
                    getValue: () => initialState,
                    focus: jest.fn(),
                    idForLabel: id,
                  };
                },
              },
              {
                label: 'Only',
                required: false,
                icon: 'doc-full',
                classname: '',
              },
            ),
          ],
        ],
      ],
      { only_block: '' },
      {
        label: '',
        required: false,
        icon: 'placeholder',
        classname: null,
        maxNum: null,
        minNum: null,
        blockCounts: {},
      },
    );

    const payload = createStreamClipboardPayload({
      type: 'only_block',
      value: 'Restored single block',
    });
    writeStreamClipboard(payload.data);

    document.body.innerHTML = '<div id="single-placeholder"></div>';
    const singleBlock = singleDef.render(
      $('#single-placeholder'),
      'single',
      [],
    );
    const pasteButton = document.querySelector(
      '[data-streamfield-action="PASTE"]',
    );
    expect(pasteButton).not.toBeNull();
    pasteButton.click();
    expect(messages).toContainEqual({
      clear: false,
      text: 'Block pasted.',
      type: 'success',
    });
    expect(singleBlock.children.length).toBe(1);
    expect(singleBlock.children[0].getState().value).toBe(
      'Restored single block',
    );
  });
});
