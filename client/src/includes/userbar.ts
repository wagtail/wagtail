/**
 * This entrypoint is not bundled with any polyfills to keep it as light as possible,
 * please stick to old JS APIs and avoid importing anything that might require a vendored module.
 * More background can be found in `rspack.config.mjs`.
 */

import { Application } from '@hotwired/stimulus';
import A11yDialog from 'a11y-dialog';
import axe, { AxeResults, Check } from 'axe-core';

import { DialogController } from '../controllers/DialogController';
import { TeleportController } from '../controllers/TeleportController';
import { WagtailMessage, getWagtailMessage } from '../utils/message';
import {
  WagtailAxeConfiguration,
  addCustomChecks,
  getAxeConfiguration,
  getCheckerReport,
  registerCustomCheck,
  renderCheckerResults,
} from './contentChecker';
import {
  type RegisteredMetric,
  contentExtractorPluginInstance,
  getPreviewContent,
  registerMetric as registerContentMetric,
  renderContentMetrics,
} from './contentMetrics';
import { InlineUserbar } from './inlineUserbar';
import { renderMetadataSection } from './metadataPreview';
import { wagtailPreviewPlugin } from './previewPlugin';

/**
 * The Wagtail Userbar component, which provides a user interface for
 * navigating and interacting with the Wagtail admin interface.
 *
 * This component implements a roving tab index for keyboard navigation.
 * @see https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#kbd_roving_tabindex - Learn more about roving tabIndex
 */
export class Userbar extends HTMLElement {
  declare trigger: HTMLElement;
  declare dialog: A11yDialog;
  declare dialogBody: HTMLElement;
  /** Target origin for cross-domain `window.postMessage` calls. */
  declare origin: string;
  declare axeConfig: WagtailAxeConfiguration | null;
  private annotations: InlineUserbar[] = [];

  connectedCallback() {
    const template = document.querySelector<HTMLTemplateElement>(
      '#wagtail-userbar-template',
    );
    if (!template) return;
    const shadowRoot = this.attachShadow({
      mode: 'open',
    });
    shadowRoot.appendChild(
      (template.content.firstElementChild as HTMLElement).cloneNode(true),
    );
    // Removes the template from html after it's being used
    template.remove();

    const userbar = shadowRoot.querySelector<HTMLDivElement>(
      '[data-wagtail-userbar]',
    );
    const trigger = userbar?.querySelector<HTMLElement>(
      '[data-wagtail-userbar-trigger]',
    );
    const list = userbar?.querySelector<HTMLUListElement>('[role=menu]');

    if (!userbar || !trigger || !list) {
      return;
    }

    // Get the origin from the data attribute only if we are in a cross-origin
    // iframe, as it's only needed in that case. Using the data attribute in a
    // same-origin iframe will cause issues if it is not set to the correct
    // value, which can happen in page previews if the page's site root host is
    // different from the host where the admin is accessed.
    const origin =
      (this.inCrossOriginIframe &&
        userbar.getAttribute('data-wagtail-userbar-origin')) ||
      '';
    // Use URL() and the current origin as a base, to allow both absolute and
    // relative origins to be used in the data attribute, while ensuring that
    // the final value is an absolute origin.
    this.origin = new URL(origin, window.location.origin).origin;

    const listItems = list.querySelectorAll('li');
    const isActiveClass = 'w-userbar--active';

    this.trigger = trigger;

    // Avoid Web Component FOUC while stylesheets are loading.
    userbar.style.display = 'none';

    /**
     * querySelector for all items that can be focused
     * tabIndex has been removed for roving tabindex compatibility
     * @see https://stackoverflow.com/questions/1599660/which-html-elements-can-receive-focus
     */
    const focusableItemSelector = `a[href],
    button:not([disabled]),
    input:not([disabled])`;

    /**
     * Reset all focusable menu items to `tabIndex = -1`
     */
    const resetItemsTabIndex = () => {
      listItems.forEach((listItem) => {
        (listItem.firstElementChild as HTMLElement).tabIndex = -1;
      });
    };

    let focusTimer: number | undefined;

    // Wait for opening transitions, but move between visible items immediately.
    // Otherwise a second key press can start from the previous item again.
    const moveFocus = (callback: () => void, delay: number) => {
      window.clearTimeout(focusTimer);
      if (list.contains(shadowRoot.activeElement)) {
        callback();
      } else {
        focusTimer = window.setTimeout(callback, delay);
      }
    };

    const showUserbar = (shouldFocus: boolean) => {
      userbar.classList.add(isActiveClass);
      trigger.setAttribute('aria-expanded', 'true');
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      list.addEventListener('click', sandboxClick, false);
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      window.addEventListener('click', clickOutside, false);

      // Start handling keyboard input now that the userbar is open.
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      userbar.addEventListener('keydown', handleUserbarItemsKeyDown, false);

      if (shouldFocus && list.querySelector(focusableItemSelector)) {
        // eslint-disable-next-line @typescript-eslint/no-use-before-define
        moveFocus(setFocusToFirstItem, 300);
      }
    };

    const hideUserbar = () => {
      window.clearTimeout(focusTimer);
      resetItemsTabIndex();
      userbar.classList.remove(isActiveClass);
      trigger.setAttribute('aria-expanded', 'false');
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      list.addEventListener('click', sandboxClick, false);
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      window.removeEventListener('click', clickOutside, false);

      // Cease handling keyboard input now that the userbar is closed.
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      userbar.removeEventListener('keydown', handleUserbarItemsKeyDown, false);
    };

    const toggleUserbar = (event: MouseEvent) => {
      event.stopPropagation();
      if (userbar.classList.contains(isActiveClass)) {
        hideUserbar();
      } else {
        showUserbar(true);
      }
    };

    const isFocusOnItems = () =>
      shadowRoot.activeElement &&
      shadowRoot.activeElement.closest('.w-userbar-nav');

    /**
     * Focus element using a roving tab index
     */
    const focusElement = (el: HTMLElement) => {
      resetItemsTabIndex();
      el.tabIndex = 0;
      moveFocus(() => {
        el.focus();
      }, 100); // Workaround, changing focus only works after a timeout
    };

    const setFocusToFirstItem = () => {
      if (listItems.length > 0) {
        focusElement(listItems[0].firstElementChild as HTMLElement);
      }
    };

    const setFocusToLastItem = () => {
      if (listItems.length > 0) {
        focusElement(
          listItems[listItems.length - 1].firstElementChild as HTMLElement,
        );
      }
    };

    const setFocusToNextItem = () => {
      const current = shadowRoot.activeElement;
      listItems.forEach((element, idx) => {
        if (element.firstElementChild === current) {
          if (idx + 1 < listItems.length) {
            focusElement(listItems[idx + 1].firstElementChild as HTMLElement);
          } else {
            // Loop around
            setFocusToFirstItem();
          }
        }
      });
    };

    const setFocusToPreviousItem = () => {
      const current = shadowRoot.activeElement;
      listItems.forEach((element, idx) => {
        if (element.firstElementChild === current) {
          if (idx > 0) {
            focusElement(listItems[idx - 1].firstElementChild as HTMLElement);
          } else {
            setFocusToLastItem();
          }
        }
      });
    };

    /**
     * This handler is responsible for keyboard input when items inside the userbar are focused.
     * It should only listen when the userbar is open.
     *
     * It is responsible for:
     * - Shifting focus using the arrow / home / end keys.
     * - Closing the menu when 'Escape' is pressed.
     */
    const handleUserbarItemsKeyDown = (event: KeyboardEvent) => {
      // Only handle keyboard input if the userbar is open
      if (trigger.getAttribute('aria-expanded') === 'true') {
        if (event.key === 'Escape') {
          hideUserbar();
          trigger.focus();
          return false;
        }

        // List items are in focus, move focus if needed
        if (isFocusOnItems()) {
          switch (event.key) {
            case 'ArrowDown':
              event.preventDefault();
              setFocusToNextItem();
              return false;
            case 'ArrowUp':
              event.preventDefault();
              setFocusToPreviousItem();
              return false;
            case 'Home':
              event.preventDefault();
              setFocusToFirstItem();
              return false;
            case 'End':
              event.preventDefault();
              setFocusToLastItem();
              return false;
            default:
              break;
          }
        }
      }
      return true;
    };

    const handleFocusChange = (event: FocusEvent) => {
      // Tabbing out of the trigger can precede the delayed first focus.
      const next = event.relatedTarget;
      if (
        !next ||
        next === trigger ||
        (next instanceof Node && list.contains(next))
      ) {
        return;
      }
      hideUserbar();
    };

    /**
     * This handler is responsible for opening the userbar with the arrow keys
     * if it's focused and not open yet. It should always be listening.
     */
    const handleTriggerKeyDown = (event: KeyboardEvent) => {
      // Check if the userbar is focused (but not open yet) and should be opened by keyboard input
      if (
        trigger === document.activeElement &&
        trigger.getAttribute('aria-expanded') === 'false'
      ) {
        switch (event.key) {
          case 'ArrowUp':
            event.preventDefault();
            showUserbar(false);

            // Workaround for focus bug
            // Needs extra delay to account for the userbar open animation. Otherwise won't focus properly.
            moveFocus(setFocusToLastItem, 300);
            break;
          case 'ArrowDown':
            event.preventDefault();
            showUserbar(false);

            // Workaround for focus bug
            // Needs extra delay to account for the userbar open animation. Otherwise won't focus properly.
            moveFocus(setFocusToFirstItem, 300);
            break;
          default:
            break;
        }
      }
    };

    const sandboxClick = (event: MouseEvent) => {
      event.stopPropagation();
    };

    const clickOutside = () => {
      hideUserbar();
    };

    trigger.addEventListener('click', toggleUserbar, false);

    // Make sure userbar is hidden when navigating back
    window.addEventListener('pageshow', hideUserbar, false);

    // Handle keyboard events on the trigger
    userbar.addEventListener('keydown', handleTriggerKeyDown);
    trigger.addEventListener('focusout', handleFocusChange);
    list.addEventListener('focusout', handleFocusChange);

    // Scroll containers can become tab stops while all menu items are
    // still at -1. Leave the tab stop to the active item.
    if (!list.hasAttribute('tabindex')) {
      list.tabIndex = -1;
    }

    // On initialisation, all menu items should be disabled for roving tab index
    resetItemsTabIndex();

    this.handleMessage = this.handleMessage.bind(this);
    this.onWindowLoad = this.onWindowLoad.bind(this);

    // Listen for messages from the parent window (e.g. preview scale).
    // Also handles scroll position restoration in cross-origin iframes.
    window.addEventListener('message', this.handleMessage);

    // The page may already be loaded, e.g. when the userbar is loaded via AJAX.
    // In this case, we need to call the initialisation function immediately.
    if (document.readyState === 'complete') {
      this.onWindowLoad();
    } else {
      // Use `load` event instead of `DOMContentLoaded`, as the document may be
      // in the "interactive" state, which likely means `DOMContentLoaded` has
      // already fired. See onWindowLoad() for more details.
      window.addEventListener('load', this.onWindowLoad);
    }
  }

  /**
   * Initialization code that must happen after the window has fully loaded.
   *
   * @remarks
   * We want to make sure that the PreviewController:
   * - has moved the id of the iframe (that is used by Axe) to the new iframe
   *   before we run Axe
   * - has set up the scroll restoration message event listener
   *
   * Both of which are done in the `load` event handler of the iframe's window.
   */
  async onWindowLoad() {
    this.postMessage({
      type: 'w-preview:request-scroll',
      origin: window.location.origin,
    });
    await this.initializeAxe();
  }

  /**
   * Register a custom check for Axe, to power a custom checker rule.
   */
  registerCheck(id: string, evaluate: Check['evaluate']) {
    registerCustomCheck(id, evaluate);
  }

  /**
   * Register a custom content metric, displayed as an extra row in the
   * content metrics sections of the checks panel and checks dialog.
   */
  registerMetric(metric: RegisteredMetric) {
    registerContentMetric(metric);
  }

  /**
   * Initialize Axe to scan the loaded page for issues.
   * @see https://github.com/dequelabs/axe-core/tree/develop/doc
   */
  async initializeAxe() {
    // Collect content data from the live preview via Axe plugin for content metrics calculation
    this.axeConfig = getAxeConfiguration(this.shadowRoot);
    if (!this.shadowRoot || !this.axeConfig) return;

    axe.configure(addCustomChecks(this.axeConfig.spec));
    axe.registerPlugin(wagtailPreviewPlugin);
    axe.plugins.wagtailPreview.add(contentExtractorPluginInstance);

    const stimulus = Application.start(
      this.shadowRoot.firstElementChild as Element,
    );

    stimulus.register('w-dialog', DialogController);
    stimulus.register('w-teleport', TeleportController);

    const modalReady = new Promise<{ body: HTMLElement; dialog: A11yDialog }>(
      (resolve) => {
        this.shadowRoot?.addEventListener(
          'w-dialog:ready',
          (({
            detail,
          }: CustomEvent<{ body: HTMLElement; dialog: A11yDialog }>) => {
            const { body, dialog } = detail;
            resolve({ body, dialog });
          }) as EventListener,
          { once: true, passive: true },
        );
      },
    );

    const { dialog, body } = await modalReady;
    this.dialog = dialog;
    this.dialogBody = body;

    const checkerTrigger = this.shadowRoot.getElementById('checker-trigger');

    const toggleAxeResults = () => {
      if (!this.dialog.shown) {
        this.dialog.show();
      } else {
        this.dialog.hide();
      }
    };

    checkerTrigger?.addEventListener('click', toggleAxeResults);

    await this.runAxe();
  }

  async runAxe() {
    if (!this.shadowRoot) return;

    const checkerResultsBox = this.shadowRoot.querySelector('#checker-results');

    const rowTemplate = this.shadowRoot.querySelector<HTMLTemplateElement>(
      '#w-content-checker-row-template',
    );

    if (!this.axeConfig || !checkerResultsBox || !rowTemplate) {
      return;
    }

    // Collect content data from the live preview via Axe plugin for content metrics calculation
    const { results, issueCount } = await getCheckerReport(this.axeConfig);

    this.trigger.querySelector('[data-w-userbar-axe-count]')?.remove();
    if (results.violations.length) {
      const errorBadge = document.createElement('span');
      errorBadge.textContent = String(issueCount);
      errorBadge.classList.add('w-userbar-axe-count');
      errorBadge.setAttribute('data-w-userbar-axe-count', String(issueCount));
      this.trigger.appendChild(errorBadge);
    }

    const innerErrorBadges = this.shadowRoot.querySelectorAll<HTMLSpanElement>(
      '[data-content-checker-count]',
    );
    innerErrorBadges.forEach((badge) => {
      badge.textContent = String(issueCount) || '0';
      badge.classList.toggle('has-errors', results.violations.length > 0);
    });

    const onClickSelector = (selectorName: string) => {
      const annotation = this.annotations.find(
        (el) => el.dataset.selector === selectorName,
      );
      if (annotation) {
        annotation.focusTarget();
      }
    };

    renderCheckerResults(
      this.dialogBody.querySelector('[data-checks-panel]') || this.dialogBody,
      results,
      this.axeConfig,
      rowTemplate,
      onClickSelector,
    );

    this.createAnnotations(results, this.axeConfig);

    // Extract the page content and render the content metrics and page
    // metadata sections of the dialog, matching the CMS's checks panel.
    await this.renderContentChecks();

    // Notify the parent window when the userbar (and thus Axe) has been
    // initialized and is ready, so that it can re-run Axe against this window.
    // We do this here instead of in connectedCallback() or initializeAxe() to
    // make sure that the message is sent only after Axe has finished running,
    // otherwise the PreviewController's Axe may try to run Axe in this window
    // while a previous run is still in progress, which will cause an error.
    // This also allows custom code in the frontend to trigger a re-run of the
    // checks both in the frontend and in the editor by calling this method.
    this.postAxeReady();
  }

  /**
   * Extract the page content and render the content metrics and page
   * metadata sections of the dialog, as part of the initial checks run.
   */
  async renderContentChecks() {
    const content = await getPreviewContent({
      targetElement: 'main, [role="main"]',
    });
    if (!content) return;

    renderContentMetrics(content, this.dialogBody);
    renderMetadataSection(content.metadata ?? null, this.dialogBody);
  }

  private createAnnotations(
    results: AxeResults,
    config: WagtailAxeConfiguration,
  ) {
    InlineUserbar.clearAnnotations(this.annotations);
    this.annotations = [];

    if (!results.violations.length) return;

    this.annotations = InlineUserbar.createAnnotations(
      results.violations,
      config.messages,
    );
  }

  get inCrossOriginIframe() {
    try {
      // Check if we can access the top window's origin.
      // If we can, it's not a cross-origin iframe.
      return !window.top?.origin;
    } catch {
      // If an error is thrown (e.g. SecurityError), it's likely cross-origin,
      // e.g. in a headless setup.
      return true;
    }
  }

  postMessage(message: WagtailMessage) {
    // Don't post messages if this window is not in an iframe.
    if (window.top === window) return;
    window.top?.postMessage({ wagtail: message }, this.origin);
  }

  postAxeReady() {
    this.postMessage({ type: 'w-userbar:axe-ready' });
  }

  handleMessage(event: MessageEvent) {
    const data = getWagtailMessage(event);
    if (!data) return;

    switch (data.type) {
      case 'w-preview:get-scroll-position':
        // This window is the old iframe
        // and the preview panel requested the scroll position
        this.postMessage({
          type: 'w-preview:set-scroll-position',
          x: window.scrollX,
          y: window.scrollY,
          origin: window.location.origin,
        });
        break;

      case 'w-preview:set-scroll-position':
        // This window is the new iframe
        // and the preview panel sent the scroll position to be restored
        window.scrollTo({ top: data.y, left: data.x, behavior: 'instant' });
        break;

      case 'w-preview:set-scale':
        for (const annotation of this.annotations) {
          annotation.setScale(data.scale);
        }
        break;

      default:
        break;
    }
  }

  disconnectedCallback() {
    InlineUserbar.clearAnnotations(this.annotations);
    this.annotations = [];
    window.removeEventListener('message', this.handleMessage);
  }
}
