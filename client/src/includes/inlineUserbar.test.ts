import { InlineUserbar } from './inlineUserbar';

customElements.define('test-inline-userbar', InlineUserbar);

describe('InlineUserbar.updatePosition', () => {
  let marker: InlineUserbar;
  let bodyStyle: string;

  beforeEach(() => {
    bodyStyle = document.body.style.cssText;
    marker = new InlineUserbar();
    marker.targetElement = document.createElement('button');
    marker.targetElement.getBoundingClientRect = () =>
      ({ left: 120, right: 200, bottom: 90 }) as DOMRect;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    document.body.style.cssText = bodyStyle;
  });

  it.each([
    ['ltr', 160, 1],
    ['rtl', 320, -1],
  ] as const)(
    'positions the marker from the %s padding edge',
    (dir, start, factor) => {
      const parent = document.createElement('div');
      parent.getBoundingClientRect = () => ({ top: 20, left: 36 }) as DOMRect;
      Object.defineProperties(parent, {
        clientLeft: { value: 4 },
        clientTop: { value: 6 },
        clientWidth: { value: 400 },
      });
      Object.defineProperty(marker, 'offsetParent', { value: parent });
      marker.style.direction = dir;

      marker.updatePosition();

      expect(
        marker.style.getPropertyValue('--inline-userbar-inline-start'),
      ).toBe(start + 'px');
      expect(marker.style.getPropertyValue('--inline-userbar-top')).toBe(
        '64px',
      );
      expect(marker.style.getPropertyValue('--w-direction-factor')).toBe(
        String(factor),
      );
    },
  );

  it.each([
    ['ltr', 30, 230],
    ['rtl', -30, 350],
  ] as const)(
    'accounts for scrolling in a positioned %s ancestor',
    (dir, scrollLeft, start) => {
      const parent = document.createElement('div');
      Object.defineProperty(marker, 'offsetParent', { value: parent });
      Object.defineProperty(parent, 'clientWidth', { value: 440 });
      marker.style.direction = dir;
      parent.scrollLeft = scrollLeft;
      parent.scrollTop = 50;

      marker.updatePosition();

      expect(
        marker.style.getPropertyValue('--inline-userbar-inline-start'),
      ).toBe(start + 'px');
      expect(marker.style.getPropertyValue('--inline-userbar-top')).toBe(
        '140px',
      );
    },
  );

  it.each(['margin: 8px', 'contain: size; will-change: opacity'])(
    'uses page scroll when the body does not establish a containing block (%s)',
    (css) => {
      Object.defineProperty(marker, 'offsetParent', { value: document.body });
      document.body.style.cssText = 'position: static; ' + css;
      jest.spyOn(document.body, 'getBoundingClientRect').mockReturnValue({
        top: 8,
        left: 8,
      } as DOMRect);
      jest.replaceProperty(window, 'scrollY', 150);
      jest
        .spyOn(document.documentElement, 'clientWidth', 'get')
        .mockReturnValue(600);
      marker.style.direction = 'rtl';

      marker.updatePosition();

      expect(
        marker.style.getPropertyValue('--inline-userbar-inline-start'),
      ).toBe('480px');
      expect(marker.style.getPropertyValue('--inline-userbar-top')).toBe(
        '240px',
      );
    },
  );

  it.each([
    'transform: translate(20px, 30px)',
    'contain: layout',
    'filter: opacity(100%)',
    'will-change: opacity, transform',
  ])(
    'uses the padding edge when the body establishes a containing block (%s)',
    (css) => {
      Object.defineProperty(marker, 'offsetParent', { value: document.body });
      document.body.style.cssText = 'position: static; ' + css;
      jest.spyOn(document.body, 'getBoundingClientRect').mockReturnValue({
        top: 30,
        left: 20,
      } as DOMRect);

      marker.updatePosition();

      expect(
        marker.style.getPropertyValue('--inline-userbar-inline-start'),
      ).toBe('180px');
      expect(marker.style.getPropertyValue('--inline-userbar-top')).toBe(
        '60px',
      );
    },
  );
});
