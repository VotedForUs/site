/**
 * The story page's half of the Microdata panel: sends the story's HTML when the
 * panel asks for it, and does nothing until then. The panel is what asks, so
 * play functions, Chromatic and the static build never run any of this.
 *
 * The static build also evaluates this file in Node, to pre-render stories.
 */
import { addons } from 'storybook/preview-api';
import { HIGHLIGHT, REMOVE_HIGHLIGHT, SCROLL_INTO_VIEW } from 'storybook/highlight';
import { ADDON_ID, HTML, LOCATE, READY, WATCH, type StoryHtml } from './events';

const ROOT = '#storybook-root';

/** A selector for one element: its place among its siblings, all the way up. */
function selectorFor(el: Element, root: Element): string {
  const steps: string[] = [];
  for (let at = el; at !== root; at = at.parentElement!) {
    steps.unshift(`:nth-child(${[...at.parentElement!.children].indexOf(at) + 1})`);
  }
  return [ROOT, ...steps].join(' > ');
}

/** The nearest element with a box: an item is often hidden, or made only of <meta>. */
function visible(el: Element, root: Element): Element | null {
  for (let at: Element | null = el; at && at !== root; at = at.parentElement) {
    if (at.getClientRects().length) return at;
  }
  return null;
}

async function start() {
  const channel = await addons.ready();
  let observer: MutationObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sent: string | undefined;

  const send = () => {
    timer = undefined;
    const html = document.querySelector(ROOT)?.innerHTML ?? '';
    if (html === sent) return;
    sent = html;
    channel.emit(HTML, { html, url: document.baseURI } satisfies StoryHtml);
  };

  channel.on(WATCH, (on: boolean) => {
    observer?.disconnect();
    clearTimeout(timer);
    timer = observer = sent = undefined;
    const root = document.querySelector(ROOT);
    if (!on || !root) return;
    send();
    // A story can change many times in a row; read it once they stop.
    observer = new MutationObserver(() => { timer ??= setTimeout(send, 100); });
    observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  });

  channel.on(LOCATE, (positions: number[]) => {
    channel.emit(REMOVE_HIGHLIGHT, ADDON_ID);
    const root = document.querySelector(ROOT);
    if (!root || !positions.length) return;
    const scopes = root.querySelectorAll('[itemscope]');
    const found = positions.map((n) => scopes[n]).filter(Boolean).map((el) => visible(el, root));
    const selectors = [...new Set(found)].filter((el) => el !== null).map((el) => selectorFor(el, root));
    if (!selectors.length) return;
    channel.emit(HIGHLIGHT, {
      id: ADDON_ID,
      selectors,
      styles: { outline: '3px solid #b4560b', outlineOffset: '2px', backgroundColor: 'rgb(180 86 11 / 12%)' },
    });
    channel.emit(SCROLL_INTO_VIEW, selectors[0]);
  });

  channel.emit(READY);
}

if (typeof document !== 'undefined') void start();
