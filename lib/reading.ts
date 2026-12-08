import { html, render } from "lit";
import baseCss from "../ui/base.css?inline";
import wordCss from "../ui/word.css?inline";
import englishCss from "../ui/english.css?inline";
import overlayCss from "../ui/overlay.css?inline";
import { WordPanel } from "../ui/word";
import { icon } from "../ui/icons";
import { isDark, normalize, rpc, validWord } from "./types";
import type { Prefs, Source } from "./types";

type ReadingState = {
  prefs: Prefs;
  words: { word: string; forms: string[] }[];
  aiReady: boolean;
};
type Hit = { word: string; token: string; start: number; end: number };
const skip =
  'script,style,noscript,textarea,input,select,button,pre,code,svg,math,[contenteditable]:not([contenteditable="false"]),[aria-hidden=true],cidian-card';
const paragraph =
  "p,li,blockquote,article,section,td,figcaption,h1,h2,h3,h4,dt,dd,div";
const palette = {
  mint: ["101,191,161", "#39977e"],
  amber: ["244,183,66", "#b0781a"],
  blue: ["102,167,234", "#3679bd"],
};

function caret(x: number, y: number) {
  return document.caretPositionFromPoint(x, y);
}
function excerpt(text: string, index: number) {
  const start = Math.max(
    text.lastIndexOf(". ", index - 1),
    text.lastIndexOf("? ", index - 1),
    text.lastIndexOf("! ", index - 1),
  );
  const tail = text.slice(index).search(/[.!?](?=\s|$)/);
  const left = Math.max(start < 0 ? 0 : start + 2, index - 170);
  const right = Math.min(
    tail < 0 ? text.length : index + tail + 1,
    index + 230,
  );
  return (
    (left > 0 && left === index - 170 ? "…" : "") +
    text.slice(left, right).replace(/\s+/g, " ").trim() +
    (right < text.length && right === index + 230 ? "…" : "")
  );
}
function context(node: Node, offset: number) {
  const element = node.nodeType === 3 ? node.parentElement : (node as Element);
  const block = element?.closest(".textLayer") || element?.closest(paragraph);
  if (!block) return excerpt(node.textContent || "", offset);
  const before = document.createRange();
  before.selectNodeContents(block);
  try {
    before.setEnd(node, offset);
  } catch {
    return excerpt(node.textContent || "", offset);
  }
  return excerpt(block.textContent || "", before.toString().length);
}

export function installReading(
  root: HTMLElement,
  metadata: () => { title: string; url: string },
) {
  const anchor = document.createElement("cidian-card");
  const trusted = location.protocol === "chrome-extension:";
  const shadow = anchor.attachShadow({ mode: trusted ? "open" : "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync([baseCss, wordCss, englishCss, overlayCss].join("\n"));
  shadow.adoptedStyleSheets = [sheet];
  const shell = document.createElement("div");
  shell.className = "ws";
  shell.hidden = true;
  shadow.append(shell);
  document.documentElement.append(anchor);
  let state: ReadingState | undefined;
  let point: DOMRect | undefined;
  let lastRange: Range | undefined;
  let openKey = "";
  let hits = new WeakMap<Node, Hit[]>();
  let seen = new Set<string>();
  let scannedCount = 0;
  let refreshTimer = 0;
  let screenTurn = 0;
  let refreshVersion = 0;
  let activated = false;
  const lifecycle = new AbortController();
  const listenerOptions = { signal: lifecycle.signal };
  const colorMode = matchMedia("(prefers-color-scheme: dark)");
  const panel = new WordPanel(draw);
  let hoverTimer = 0,
    dismissTimer = 0;
  let hoverCard = false;
  function cancelHover() {
    window.clearTimeout(hoverTimer);
    window.clearTimeout(dismissTimer);
  }
  function close() {
    cancelHover();
    hoverCard = false;
    ++screenTurn;
    point = undefined;
    lastRange = undefined;
    openKey = "";
    shell.hidden = true;
    render(html``, shell);
  }
  function draw() {
    if (!point || !state) return;
    const { prefs } = state;
    shell.dataset.theme = isDark(prefs.theme) ? "dark" : "light";
    shell.style.setProperty("--word-size", prefs.size + "px");
    shell.hidden = false;
    render(
      html`<header class="overlay-top">
          <span class="brand-icon">${icon("sprout", 15)}</span
          ><strong
            >词点 WordDot ·
            ${openKey.startsWith("hover:") ? "悬停查词" : openKey.startsWith("mark:") ? "再次遇见" : "划词"}</strong
          >
          <button
            class="ws-btn quiet square push"
            aria-label="关闭词卡"
            title="关闭"
            @click=${close}
          >
            ${icon("x", 16)}
          </button>
        </header>
        ${panel.render()}`,
      shell,
    );
    position();
  }
  function position() {
    if (!point || shell.hidden) return;
    const width = shell.offsetWidth,
      height = shell.offsetHeight;
    const below = point.bottom + 9;
    const above = point.top - 9 - height;
    const top =
      below + height <= innerHeight - 8
        ? below
        : above >= 8
          ? above
          : Math.max(8, innerHeight - height - 8);
    shell.style.left =
      Math.round(Math.min(Math.max(point.left, 8), innerWidth - width - 8)) +
      "px";
    shell.style.top = Math.round(top) + "px";
  }
  function show(
    range: Range,
    token: string,
    savedWord?: string,
    hover = false,
  ) {
    if (!state) return;
    const box = range.getBoundingClientRect();
    if (!box.width && !box.height) return;
    const key =
      (hover ? "hover:" : savedWord ? "mark:" : "selection:") +
      token +
      ":" +
      Math.round(box.x) +
      ":" +
      Math.round(box.y);
    if (key === openKey) return;
    hoverCard = hover;
    openKey = key;
    point = box;
    lastRange = range;
    const source: Source = {
      ...metadata(),
      text: context(range.startContainer, range.startOffset) || token,
      at: Date.now(),
    };
    void panel.open(token, {
      source,
      savedWord,
      aiReady: state.aiReady,
      onUpdate: () => void sync(),
    });
  }
  async function sync() {
    const version = ++refreshVersion;
    try {
      const next = await rpc<ReadingState>("readerState");
      if (version !== refreshVersion || lifecycle.signal.aborted) return;
      state = next;
      if (!next.prefs.hover) {
        cancelHover();
        if (hoverCard) close();
      }
      const [rgb, edge] = palette[next.prefs.tint];
      root.style.setProperty(
        "--cidian-mark",
        "rgba(" + rgb + "," + next.prefs.opacity / 100 + ")",
      );
      root.style.setProperty("--cidian-edge", edge || "#39977e");
      schedule();
      if (point) draw();
    } catch {}
  }
  function schedule() {
    if (lifecycle.signal.aborted) return;
    clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(scan, 160);
  }
  function scan() {
    if (!state) return;
    hits = new WeakMap();
    scannedCount = 0;
    CSS.highlights.delete("cidian-revisit");
    if (
      !state.prefs.mark ||
      !state.words.length ||
      (!document.hasFocus() && !activated)
    )
      return;
    const index = new Map<string, string>();
    if (state.prefs.family)
      for (const { word, forms } of state.words)
        for (const form of forms) index.set(form, word);
    for (const { word } of state.words) index.set(word, word);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const host = node.parentElement;
        return !host ||
          host.closest(skip) ||
          !/[A-Za-z]/.test(node.textContent || "")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    });
    const ranges: Range[] = [];
    const occurrences = new Map<string, Source>();
    const isPDF = root.id === "pdf-pages";
    const visible = new WeakMap<Element, boolean>();
    const segmenter = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;
    let node: Node | null,
      total = 0;
    while (
      (node = walker.nextNode()) &&
      ++total <= 40000 &&
      ranges.length < 3000
    ) {
      const found: Hit[] = [];
      for (const match of (node.textContent || "").matchAll(segmenter)) {
        const word = index.get(normalize(match[0]));
        if (!word) continue;
        const start = match.index,
          end = match.index + match[0].length;
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, end);
        const element = node.parentElement!;
        if (!visible.has(element))
          visible.set(
            element,
            element.checkVisibility({ checkVisibilityCSS: true }),
          );
        if (!visible.get(element)) continue;
        // PDF text is an invisible selection layer; its layout still provides inline boxes.
        if (!isPDF && element.closest("[hidden]")) continue;
        ranges.push(range);
        found.push({ word, token: match[0], start, end });
        if (!occurrences.has(word) && occurrences.size < 100)
          occurrences.set(word, {
            ...metadata(),
            text: context(node, start) || match[0],
            at: Date.now(),
          });
        if (ranges.length >= 3000) break;
      }
      if (found.length) hits.set(node, found);
    }
    scannedCount = ranges.length;
    if (ranges.length)
      CSS.highlights.set("cidian-revisit", new Highlight(...ranges));
    const events = [...occurrences]
      .map(([word, source]) => ({
        word,
        source,
        id: JSON.stringify([word, source.title, source.url, source.text]),
      }))
      .filter((event) => !seen.has(event.id));
    for (const { id } of events) seen.add(id);
    if (events.length)
      void rpc("seen", { events }).catch(() => {
        for (const { id } of events) seen.delete(id);
      });
  }
  function selection() {
    if (!state?.prefs.select) return false;
    const active = getSelection();
    if (!active || active.isCollapsed || !active.rangeCount) return false;
    const range = active.getRangeAt(0);
    const word = normalize(active.toString());
    const selectedElement = range.startContainer.parentElement;
    if (
      !validWord(word) ||
      !root.contains(range.commonAncestorContainer) ||
      selectedElement?.closest(skip)
    )
      return false;
    show(range.cloneRange(), active.toString().trim());
    return true;
  }
  function pointer(e: PointerEvent) {
    if (!e.isTrusted || e.button !== 0 || e.composedPath().includes(anchor))
      return;
    activated = true;
    const seq = ++screenTurn;
    window.setTimeout(() => {
      if (seq !== screenTurn) return;
      if (selection()) return;
      const mark =
        e.target instanceof Element &&
        !e.target.closest("a,button,[role=button]") &&
        caret(e.clientX, e.clientY);
      if (mark && root.contains(mark.offsetNode)) {
        const hit = hits
          .get(mark.offsetNode)
          ?.find(
            (item) => mark.offset >= item.start && mark.offset <= item.end,
          );
        if (hit) {
          const range = document.createRange();
          range.setStart(mark.offsetNode, hit.start);
          range.setEnd(mark.offsetNode, hit.end);
          const rects = Array.from(range.getClientRects());
          if (
            rects.some(
              (rect) =>
                e.clientX >= rect.left - 1 &&
                e.clientX <= rect.right + 1 &&
                e.clientY >= rect.top &&
                e.clientY <= rect.bottom,
            )
          ) {
            show(range, hit.token, hit.word);
            return;
          }
        }
      }
      close();
    }, 45);
  }
  function hoverAt(x: number, y: number) {
    const hit = caret(x, y);
    if (
      !hit ||
      hit.offsetNode.nodeType !== Node.TEXT_NODE ||
      !root.contains(hit.offsetNode)
    )
      return;
    const node = hit.offsetNode as Text;
    if (
      node.parentElement?.closest(
        skip + ', [role="textbox"], [role="button"], [hidden]',
      )
    )
      return;
    // The caret is the nearest insertion point, even when the pointer is over whitespace.
    // Limit both the text search and the final hit to the painted word.
    const offset = hit.offset;
    const left = Math.max(0, offset - 65),
      right = Math.min(node.length, offset + 65);
    const slice = node.data.slice(left, right);
    for (const match of slice.matchAll(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)) {
      const start = left + match.index,
        end = start + match[0].length;
      if (offset < start || offset > end || !validWord(normalize(match[0])))
        continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      if (
        !Array.from(range.getClientRects()).some(
          (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
        )
      )
        continue;
      const saved = hits
        .get(node)
        ?.find((h) => h.start === start && h.end === end)?.word;
      return { range, token: match[0], saved };
    }
  }
  function dismissHover() {
    window.clearTimeout(dismissTimer);
    if (hoverCard)
      dismissTimer = window.setTimeout(() => {
        if (hoverCard) close();
      }, 260);
  }
  function hoverMove(e: PointerEvent) {
    if (!e.isTrusted || e.pointerType !== "mouse") return;
    cancelHover();
    if (e.composedPath().includes(anchor)) return;
    if (
      !state?.prefs.hover ||
      e.buttons ||
      (point && !hoverCard) ||
      getSelection()?.isCollapsed === false
    )
      return;
    const { clientX: x, clientY: y } = e;
    const target = e.target instanceof Element ? e.target : null;
    if (!target || !root.contains(target) || target.closest(skip)) {
      dismissHover();
      return;
    }
    if (
      hoverCard &&
      lastRange &&
      Array.from(lastRange.getClientRects()).some(
        (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
      )
    )
      return;
    hoverTimer = window.setTimeout(() => {
      if (!state?.prefs.hover || lifecycle.signal.aborted) return;
      const word = hoverAt(x, y);
      if (word) {
        window.clearTimeout(dismissTimer);
        show(word.range, word.token, word.saved, true);
      } else dismissHover();
    }, state.prefs.hoverDelay);
  }
  document.addEventListener("pointermove", hoverMove, {
    ...listenerOptions,
    passive: true,
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      cancelHover();
      if (e.composedPath().includes(anchor)) hoverCard = false;
    },
    listenerOptions,
  );
  document.addEventListener(
    "pointerout",
    (e) => {
      if (!e.relatedTarget) {
        cancelHover();
        dismissHover();
      }
    },
    listenerOptions,
  );
  window.addEventListener(
    "blur",
    () => {
      cancelHover();
      if (hoverCard) close();
    },
    listenerOptions,
  );
  document.addEventListener("pointerup", pointer, listenerOptions);
  document.addEventListener(
    "keyup",
    (e) => {
      if (!e.isTrusted) return;
      if (e.key === "Escape") close();
      if (e.key === "Shift" && !e.composedPath().includes(anchor)) selection();
    },
    listenerOptions,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted) return;
      if (e.altKey && e.shiftKey && e.code === "KeyD" && selection())
        e.preventDefault();
    },
    listenerOptions,
  );
  window.addEventListener(
    "scroll",
    (event) => {
      if (event.composedPath().includes(anchor)) return;
      cancelHover();
      if (!lastRange) return;
      const box = lastRange.getBoundingClientRect();
      if (!box.height || box.bottom < 0 || box.top > innerHeight) close();
      else {
        point = box;
        position();
      }
    },
    { ...listenerOptions, passive: true, capture: true },
  );
  window.addEventListener("resize", position, listenerOptions);
  window.addEventListener(
    "focus",
    () => {
      activated = true;
      schedule();
    },
    listenerOptions,
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) {
        activated = true;
        schedule();
      }
    },
    listenerOptions,
  );
  colorMode.addEventListener("change", draw, listenerOptions);
  const onMessage: Parameters<
    typeof chrome.runtime.onMessage.addListener
  >[0] = (m, _sender, reply) => {
    if (m?.type === "cidian:update") void sync();
    if (m?.type === "cidian:tab")
      reply({ count: scannedCount, active: state?.prefs.mark ?? false });
  };
  chrome.runtime.onMessage.addListener(onMessage);
  const onStorage: Parameters<
    typeof chrome.storage.onChanged.addListener
  >[0] = (changes, area) => {
    if (
      area === "local" &&
      (changes.prefs ||
        changes.ai ||
        Object.entries(changes).some(
          ([key, change]) =>
            key.startsWith("word:") && (!change.oldValue || !change.newValue),
        ))
    )
      void sync();
  };
  if (trusted) chrome.storage.onChanged.addListener(onStorage);
  const observer = new MutationObserver(schedule);
  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden", "class", "aria-hidden"],
  });
  activated = !document.hidden;
  void sync();
  return {
    refresh: schedule,
    close,
    dispose() {
      lifecycle.abort();
      observer.disconnect();
      clearTimeout(refreshTimer);
      chrome.runtime.onMessage.removeListener(onMessage);
      if (trusted) chrome.storage.onChanged.removeListener(onStorage);
      CSS.highlights.delete("cidian-revisit");
      close();
      anchor.remove();
    },
  };
}
