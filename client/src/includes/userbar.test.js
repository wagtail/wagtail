import { getCheckerReport, renderCheckerResults } from './contentChecker';
import { Userbar } from './userbar';

jest.mock('./contentChecker', () => ({
  ...jest.requireActual('./contentChecker'),
  getCheckerReport: jest.fn(),
  renderCheckerResults: jest.fn(),
}));
jest.mock('./contentMetrics', () => ({
  ...jest.requireActual('./contentMetrics'),
  getPreviewContent: jest.fn(),
}));

customElements.define('wagtail-userbar', Userbar);

describe('Userbar content checker annotations', () => {
  const runChecks = async ({ inPreviewPanel }) => {
    document.body.innerHTML = '<main><h2></h2></main>';
    const userbar = document.createElement('wagtail-userbar');
    document.body.appendChild(userbar);
    userbar.attachShadow({ mode: 'open' }).innerHTML = `
      <aside ${inPreviewPanel ? 'hidden' : ''}>
        <div id="checker-results"></div>
        <template id="w-content-checker-row-template"></template>
      </aside>`;
    userbar.trigger = document.createElement('button');
    userbar.dialogBody = document.createElement('div');
    userbar.axeConfig = { messages: {} };
    getCheckerReport.mockResolvedValue({
      results: {
        violations: [
          { id: 'empty-heading', help: 'Empty', nodes: [{ target: ['h2'] }] },
        ],
      },
      issueCount: 1,
    });
    await userbar.runAxe();
    const onClickSelector = renderCheckerResults.mock.lastCall[4];
    return { onClickSelector };
  };

  it('adds annotations within the preview panel', async () => {
    await runChecks({ inPreviewPanel: true });
    expect(document.querySelector('wagtail-inline-userbar')).not.toBeNull();
  });

  it('does not add annotations outside of the preview panel', async () => {
    const { onClickSelector } = await runChecks({ inPreviewPanel: false });
    expect(document.querySelector('wagtail-inline-userbar')).toBeNull();

    const heading = document.querySelector('h2');
    heading.scrollIntoView = jest.fn();
    onClickSelector('h2');
    expect(heading.scrollIntoView).toHaveBeenCalled();
    expect(heading.style.outline).not.toBe('');
  });
});
