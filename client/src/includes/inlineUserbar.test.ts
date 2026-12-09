import type { Result } from 'axe-core';
import { InlineUserbar } from './inlineUserbar';

if (!customElements.get('wagtail-inline-userbar')) {
  customElements.define('wagtail-inline-userbar', InlineUserbar);
}

const makeViolation = (id: string, selectors: string[]): Result =>
  ({
    id,
    help: `${id} help`,
    description: `${id} description`,
    nodes: selectors.map((selector) => ({ target: [selector] })),
  }) as unknown as Result;

describe('InlineUserbar', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('inserts annotations right after standard elements', () => {
    document.body.innerHTML = '<h2 id="heading"></h2><p>Next</p>';

    const annotations = InlineUserbar.createAnnotations(
      [makeViolation('empty-heading', ['#heading'])],
      {
        'empty-heading': {
          error_name: 'Empty heading found',
          help_text: 'Use meaningful text',
        },
      },
    );

    expect(annotations).toHaveLength(1);
    const heading = document.getElementById('heading')!;
    expect(heading.nextElementSibling).toBe(annotations[0]);
    expect(annotations[0].getAttribute('data-selector')).toBe('#heading');
    expect(annotations[0].getAttribute('data-error-name')).toBe(
      'Empty heading found',
    );
    expect(annotations[0].getAttribute('data-help-text')).toBe(
      'Use meaningful text',
    );

    InlineUserbar.clearAnnotations(annotations);
    expect(document.querySelectorAll('wagtail-inline-userbar')).toHaveLength(0);
  });

  it('inserts annotations after the table rather than inside table rows for empty th elements', () => {
    document.body.innerHTML = `
      <table id="data-table">
        <thead>
          <tr id="header-row">
            <th id="empty-th" scope="col"></th>
            <th scope="col">Name</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Ada</th>
            <td>Text</td>
          </tr>
        </tbody>
      </table>
      <p id="after-table">After</p>
    `;

    const annotations = InlineUserbar.createAnnotations(
      [makeViolation('empty-table-header', ['#empty-th'])],
      {
        'empty-table-header': {
          error_name: 'Table header text is empty',
          help_text: 'Use meaningful text for screen reader users',
        },
      },
    );

    expect(annotations).toHaveLength(1);
    const table = document.getElementById('data-table')!;
    const headerRow = document.getElementById('header-row')!;

    // The header row must keep only its original two cells.
    expect(headerRow.children).toHaveLength(2);
    expect(table.querySelector('wagtail-inline-userbar')).toBeNull();
    expect(table.nextElementSibling).toBe(annotations[0]);
    expect(annotations[0].getAttribute('data-selector')).toBe('#empty-th');
  });

  it('preserves document order when multiple annotations target the same table', () => {
    document.body.innerHTML = `
      <table id="data-table">
        <thead>
          <tr>
            <th id="th-1"></th>
            <th id="th-2"></th>
          </tr>
        </thead>
        <tbody>
          <tr id="row-2">
            <th id="th-3"></th>
            <td>Text</td>
          </tr>
        </tbody>
      </table>
    `;

    const annotations = InlineUserbar.createAnnotations(
      [makeViolation('empty-table-header', ['#th-1', '#th-2', '#th-3'])],
      {},
    );

    expect(annotations).toHaveLength(3);
    const table = document.getElementById('data-table')!;
    expect(table.querySelector('wagtail-inline-userbar')).toBeNull();
    expect(table.nextElementSibling).toBe(annotations[0]);
    expect(annotations[0].nextElementSibling).toBe(annotations[1]);
    expect(annotations[1].nextElementSibling).toBe(annotations[2]);
    expect(annotations.map((el) => el.getAttribute('data-selector'))).toEqual([
      '#th-1',
      '#th-2',
      '#th-3',
    ]);
  });

  it('places annotations after the inner table for nested tables', () => {
    document.body.innerHTML = `
      <table id="outer-table">
        <tbody>
          <tr>
            <td id="outer-cell">
              <table id="inner-table">
                <tbody>
                  <tr id="inner-row">
                    <th id="inner-th"></th>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    `;

    const annotations = InlineUserbar.createAnnotations(
      [makeViolation('empty-table-header', ['#inner-th'])],
      {},
    );

    expect(annotations).toHaveLength(1);
    const innerTable = document.getElementById('inner-table')!;
    const innerRow = document.getElementById('inner-row')!;
    const outerCell = document.getElementById('outer-cell')!;

    expect(innerRow.children).toHaveLength(1);
    expect(innerTable.nextElementSibling).toBe(annotations[0]);
    expect(annotations[0].parentElement).toBe(outerCell);
  });

  it('keeps annotations inside td when targeting a non-table element inside a cell', () => {
    document.body.innerHTML = `
      <table id="data-table">
        <tbody>
          <tr id="data-row">
            <td id="cell"><a id="empty-link" href="#"></a></td>
          </tr>
        </tbody>
      </table>
    `;

    const annotations = InlineUserbar.createAnnotations(
      [makeViolation('link-name', ['#empty-link'])],
      {},
    );

    expect(annotations).toHaveLength(1);
    const row = document.getElementById('data-row')!;
    const cell = document.getElementById('cell')!;
    const link = document.getElementById('empty-link')!;

    expect(row.children).toHaveLength(1);
    expect(link.nextElementSibling).toBe(annotations[0]);
    expect(annotations[0].parentElement).toBe(cell);
  });

  it('inserts annotations outside CSS display:table containers', () => {
    document.body.innerHTML = `
      <div id="css-table" style="display: table;">
        <div id="css-row" style="display: table-row;">
          <div id="css-th" role="columnheader" style="display: table-cell;"></div>
        </div>
      </div>
    `;

    const annotations = InlineUserbar.createAnnotations(
      [makeViolation('empty-table-header', ['#css-th'])],
      {},
    );

    expect(annotations).toHaveLength(1);
    const cssTable = document.getElementById('css-table')!;
    const cssRow = document.getElementById('css-row')!;
    expect(cssRow.children).toHaveLength(1);
    expect(cssTable.nextElementSibling).toBe(annotations[0]);
  });

  it('inserts annotations outside select, picture, and svg containers and safely handles html', () => {
    document.body.innerHTML = `
      <select id="select"><option id="opt">One</option></select>
      <picture id="pic"><img id="pic-img" alt="bad_alt.png" /></picture>
      <svg id="svg"><rect id="svg-rect" /></svg>
    `;

    const annotations = InlineUserbar.createAnnotations(
      [
        makeViolation('custom-opt', ['#opt']),
        makeViolation('alt-text-quality', ['#pic-img']),
        makeViolation('custom-svg', ['#svg-rect']),
        makeViolation('html-has-lang', ['html']),
      ],
      {},
    );

    expect(annotations).toHaveLength(4);
    expect(document.getElementById('select')!.nextElementSibling).toBe(
      annotations[0],
    );
    expect(document.getElementById('pic')!.nextElementSibling).toBe(
      annotations[1],
    );
    expect(document.getElementById('svg')!.nextElementSibling).toBe(
      annotations[2],
    );
    expect(annotations[3].parentElement).toBe(document.body);
  });
});
