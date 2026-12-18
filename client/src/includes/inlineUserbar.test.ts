import type { Result } from 'axe-core';
import type { ErrorMessages } from './contentChecker';
import { InlineUserbar } from './inlineUserbar';

describe('InlineUserbar.createAnnotations', () => {
  const messages: ErrorMessages = {
    'empty-table-header': {
      error_name: 'Empty table header',
      help_text: 'Add text to this header cell or change it to a <td>.',
    },
  };

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('inserts annotation inside <th>/<td> so no extra table cell is added to <tr>', () => {
    document.body.innerHTML = `
      <table>
        <thead>
          <tr id="header-row">
            <th id="empty-th"></th>
            <th id="name-th">Name</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th id="row-th">Ada</th>
            <td id="cell-td">Text</td>
          </tr>
        </tbody>
      </table>
    `;

    const violations = [
      {
        id: 'empty-table-header',
        help: 'Table header text must not be empty',
        nodes: [{ target: ['#empty-th'] }, { target: ['#cell-td'] }],
      },
    ] as unknown as Result[];

    const annotations = InlineUserbar.createAnnotations(violations, messages);

    expect(annotations).toHaveLength(2);
    const headerRow = document.getElementById('header-row')!;
    expect(headerRow.children).toHaveLength(2);
    expect(document.getElementById('empty-th')!.lastElementChild).toBe(
      annotations[0],
    );
    expect(document.getElementById('cell-td')!.lastElementChild).toBe(
      annotations[1],
    );

    InlineUserbar.clearAnnotations(annotations);
    expect(document.querySelectorAll('wagtail-inline-userbar')).toHaveLength(0);
  });

  it('inserts annotation after the enclosing <table> for table structural elements', () => {
    document.body.innerHTML = `
      <table id="data-table">
        <tbody>
          <tr id="bad-row"><td>Cell</td></tr>
        </tbody>
      </table>
    `;

    const violations = [
      {
        id: 'empty-table-header',
        help: 'Table row issue',
        nodes: [{ target: ['#bad-row'] }],
      },
    ] as unknown as Result[];

    const annotations = InlineUserbar.createAnnotations(violations, messages);

    expect(annotations).toHaveLength(1);
    const table = document.getElementById('data-table')!;
    expect(table.nextElementSibling).toBe(annotations[0]);
    expect(document.getElementById('bad-row')!.nextElementSibling).toBeNull();
  });

  it('keeps inserting afterend for regular non-table elements', () => {
    document.body.innerHTML = '<h2 id="heading"></h2>';

    const violations = [
      {
        id: 'empty-heading',
        help: 'Heading must not be empty',
        nodes: [{ target: ['#heading'] }],
      },
    ] as unknown as Result[];

    const annotations = InlineUserbar.createAnnotations(violations, messages);

    expect(annotations).toHaveLength(1);
    expect(document.getElementById('heading')!.nextElementSibling).toBe(
      annotations[0],
    );
  });
});
