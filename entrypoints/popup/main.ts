import { html, render, nothing } from "lit";
import "../../ui/base.css";
import "../../ui/word.css";
import "../../ui/english.css";
import "./popup.css";
import { icon } from "../../ui/icons";
import { brand, theme } from "../../ui/shared";
import { WordPanel } from "../../ui/word";
import { normalize, rpc, validWord } from "../../lib/types";
import type { Snapshot } from "../../lib/types";

const root = document.querySelector<HTMLElement>("#app")!;
const panel = new WordPanel(draw);
let state: Snapshot | undefined;
let count: number | undefined;
let lookup = false;
let error = "";
let input = "";
let isPdf = false;
let activeURL = "";
async function sync() {
  state = await rpc<Snapshot>("snapshot");
  theme(state.prefs.theme);
  draw();
}
function open(page: string) {
  void rpc("open", { page }).catch(report);
}
function report(e: unknown) {
  error = (e as Error).message;
  draw();
}
function search(e: SubmitEvent) {
  e.preventDefault();
  error = "";
  if (!validWord(normalize(input))) {
    error = "请输入一个英文单词。";
    draw();
    return;
  }
  lookup = true;
  void panel.open(input, {
    aiReady: state?.aiReady ?? false,
    onUpdate: () => void sync(),
  });
}
async function setMark() {
  if (!state) return;
  await rpc("prefs", { patch: { mark: !state.prefs.mark } });
  count = undefined;
  await sync();
}
function draw() {
  const due = state?.cards.filter((c) => c.due <= Date.now()).length;
  render(
    html`
      <header class="popup-head">
        <div class="row">${brand()}</div>
        <button
          class="ws-btn quiet square"
          title="设置"
          aria-label="设置"
          @click=${() => open("settings")}
        >
          ${icon("settings", 17)}
        </button>
      </header>
      <div class="popup-main">
        <div class="kicker">阅读工具</div>
        <h1>快速查词</h1>
        <form class="search-line" @submit=${search}>
          <label class="search-field"
            >${icon("search", 16)}<input
              class="ws-field"
              aria-label="英文单词"
              placeholder="输入英文单词"
              .value=${input}
              @input=${(e: InputEvent) => {
                input = (e.target as HTMLInputElement).value;
              }}
          /></label>
          <button class="ws-btn primary" type="submit">查询</button>
        </form>
        ${error ? html`<p class="error" role="alert">${error}</p>` : nothing}
        ${
          lookup
            ? html`<div class="result">${panel.render()}</div>`
            : html` <div class="popup-status">
                  <div class="row">
                    ${icon("eye", 17)}
                    <div>
                      <strong>网页生词高亮</strong>
                      <p class="micro">
                        ${count === undefined ? "在普通网页中标出已收藏的词" : "当前网页 · " + count + " 处"}
                      </p>
                    </div>
                    <button
                      class="switch push"
                      role="switch"
                      aria-label="网页生词高亮"
                      aria-checked=${state?.prefs.mark ? "true" : "false"}
                      ?disabled=${!state}
                      @click=${() => void setMark().catch(report)}
                    ></button>
                  </div>
                </div>
                <div class="shortcuts">
                  <button class="shortcut" @click=${() => open("library")}>
                    <span class="tile-icon">${icon("book", 18)}</span
                    ><span
                      ><strong>生词本</strong
                      ><small
                        >${state?.cards.length ?? "–"} 个已收藏</small
                      ></span
                    >${icon("chevron", 15)}
                  </button>
                  <button class="shortcut" @click=${() => open("review")}>
                    <span class="tile-icon">${icon("repeat", 18)}</span
                    ><span
                      ><strong>回顾</strong
                      ><small>${due ?? "–"} 个待复习</small></span
                    >${icon("chevron", 15)}
                  </button>
                </div>`
        }
      </div>
      <footer class="popup-foot">
        <button
          class="ws-btn quiet"
          @click=${() => {
            if (isPdf) {
              void chrome.tabs
                .create({
                  url:
                    chrome.runtime.getURL("reader.html") +
                    "?url=" +
                    encodeURIComponent(activeURL),
                })
                .catch(report);
            } else open("reader");
          }}
        >
          ${icon("file", 16)} ${isPdf ? "在词点中打开此 PDF" : "打开 PDF"}
        </button>
        <button class="ws-btn quiet" @click=${() => open("home")}>
          阅读工作台 ${icon("external", 15)}
        </button>
      </footer>
    `,
    root,
  );
}
draw();
void sync().catch(report);
void chrome.tabs
  .query({ active: true, currentWindow: true })
  .then(async ([tab]) => {
    if (tab?.id == null) return;
    activeURL = tab.url || "";
    isPdf = /\.pdf(?:[?#]|$)/i.test(activeURL) && /^https?:/.test(activeURL);
    try {
      count = (
        await chrome.tabs.sendMessage(tab.id, { type: "cidian:tab" })
      )?.count;
    } catch {}
    draw();
  });
