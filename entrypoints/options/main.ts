import { html, render, nothing } from "lit";
import "../../ui/base.css";
import "./style.css";
import "../../ui/marks.css";
import "../../ui/english.css";
import { EnglishPanel } from "../../ui/english";
import { englishSources, oxfordHost, type OxfordConfig } from "../../lib/types";
import { icon, type Icon } from "../../ui/icons";
import { brand, theme, empty, exportCSV } from "../../ui/shared";
import { sentence, speech } from "../../ui/word";
import { installReading } from "../../lib/reading";
import {
  apiURL,
  dayLabel,
  emptyAI,
  emptyTranslator,
  rpc,
  site,
} from "../../lib/types";
import type { AI, Card, Prefs, Snapshot, Translator } from "../../lib/types";

const root = document.querySelector<HTMLElement>("#app")!;
const pages = {
  home: "工作台",
  library: "生词本",
  review: "回顾",
  settings: "设置",
} as const;
type Page = keyof typeof pages;
function route(): Page {
  const hash = location.hash.slice(1);
  return Object.hasOwn(pages, hash) ? (hash as Page) : "home";
}
let page = route(),
  state: Snapshot;
let activeWord = "",
  query = "",
  filter = "all",
  limit = 60,
  confirmDelete = false;
let notice = "",
  error = "",
  menu = false,
  revealed = false,
  reviewWord = "",
  sessionCount = 0,
  reviewBusy = false;
let ai: AI = { ...emptyAI },
  translator: Translator = { ...emptyTranslator },
  servicesLoaded = false;
let homeReader: ReturnType<typeof installReading> | undefined;
let readingRoot: HTMLElement | null = null;
let toastTimer = 0;
const savedEnglish = new EnglishPanel(draw);
let savedEnglishKey = "";
let oxford: OxfordConfig = { id: "", key: "", sandbox: false };
function englishFor(word: string) {
  const key = page + "/" + word + "/" + state.prefs.englishSource;
  if (key !== savedEnglishKey) {
    savedEnglishKey = key;
    void savedEnglish.open(word, state.prefs.englishSource);
  }
  return savedEnglish.render();
}
function message(s: string) {
  notice = s;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    notice = "";
    draw();
  }, 2400);
  draw();
}
function report(e: unknown) {
  error = (e as Error).message || String(e);
  draw();
}
const run = (fn: () => Promise<unknown>) => void fn().catch(report);
async function sync() {
  state = await rpc<Snapshot>("snapshot");
  theme(state.prefs.theme);
  draw();
}
async function loadServices() {
  if (servicesLoaded) return;
  [ai, translator, oxford] = await Promise.all([
    rpc<AI>("getAI"),
    rpc<Translator>("getTranslator"),
    rpc<OxfordConfig>("getOxford"),
  ]);
  servicesLoaded = true;
  draw();
}
function go(p: Page) {
  if (p === page) {
    menu = false;
    draw();
    return;
  }
  location.hash = p;
}
const due = () =>
  state.cards.filter((c) => c.due <= Date.now()).sort((a, b) => a.due - b.due);
const recent = () => [...state.cards].sort((a, b) => b.updated - a.updated);
function detail(word: string) {
  activeWord = word;
  confirmDelete = false;
  go("library");
  draw();
}
function nav(p: Page, i: Icon) {
  return html`<button
    class="nav"
    aria-current=${p === page ? "page" : nothing}
    @click=${() => go(p)}
  >
    ${icon(i)}<span>${pages[p]}</span>
  </button>`;
}
function title(name: string, sub: string) {
  return html`<div class="page-title">
    <h1>${name}</h1>
    <p>${sub}</p>
  </div>`;
}
function shortcut(i: Icon, name: string, sub: string, click: () => void) {
  return html`<button class="action-card" @click=${click}>
    <span class="tile-icon">${icon(i, 20)}</span
    ><span><strong>${name}</strong><small>${sub}</small></span
    ><i>${icon("arrow", 17)}</i>
  </button>`;
}
function metric(i: Icon, num: number, label: string) {
  return html`<div class="metric">
    ${icon(i, 17)}
    <div><strong>${num}</strong><span>${label}</span></div>
  </div>`;
}
function home() {
  const all = state.cards;
  const samples = recent().slice(0, 4);
  return html` <section class="hero">
      <div class="hero-copy">
        <div class="kicker">词点 WordDot · 英语阅读工作台</div>
        <h1>Words grow<br />in context.</h1>
        <p>让生词在阅读中自然复现。</p>
      </div>
      <div class="plate" aria-label="学习流程：阅读、收藏、回顾">
        <div class="plate-top">
          <span>READING NOTES</span>${icon("sprout", 16)}
        </div>
        <div class="specimen">
          <span lang="en">context</span><i>/ˈkɒntekst/</i>
        </div>
        <div class="plate-lines"><span>n.</span> 语境；上下文</div>
        <div class="plate-foot">
          <span>阅读</span>→<span>收藏</span>→<span>回顾</span>
        </div>
      </div>
    </section>
    <div class="actions">
      ${shortcut("book", "打开生词本", "查看释义、笔记与原句", () => go("library"))}
      ${shortcut("repeat", "开始回顾", due().length + " 个词可以复习", () => go("review"))}
      ${shortcut("file", "阅读 PDF", "打开本机的 PDF 文件", () => run(() => rpc("open", { page: "reader" })))}
    </div>
    <div class="metrics">
      ${metric("bookmark", all.length, "已收藏")}${metric("clock", due().length, "待回顾")}${metric(
        "globe",
        all.reduce((n, c) => n + c.contexts.length, 0),
        "收藏语境",
      )}${metric(
        "check",
        all.reduce((n, c) => n + c.reviews, 0),
        "已回顾次数",
      )}
    </div>
    <div class="home-bottom">
      <section class="line-section">
        <h2>最近收藏</h2>
        ${
          samples.length
            ? samples.map(
                (c) =>
                  html`<button
                    class="recent-line"
                    @click=${() => detail(c.word)}
                  >
                    <span
                      ><b>${c.word}</b
                      ><small
                        >${c.meaning.split("\n")[0] || "暂无释义"}</small
                      ></span
                    >${icon("chevron", 16)}
                  </button>`,
              )
            : html`<div class="intro-empty">
                <span class="tile-icon">${icon("bookmark")}</span>
                <div>
                  <strong>还没有收藏的单词</strong>
                  <p>选中右边短文里的英文单词，即可查义并收藏。</p>
                </div>
              </div>`
        }
      </section>
      <section class="line-section trial">
        <h2>试读短文</h2>
        <p id="trial-text" lang="en">
          A seed can <em>develop</em> roots in a few days. Words grow in much
          the same way: each new context helps a meaning settle in.
        </p>
          <span class="micro">${state.prefs.hover?"将鼠标停在单词上试试。":"选中一个英文单词试试。"}</span>
      </section>
    </div>`;
}
function saveNote(c: Card) {
  const field = root.querySelector<HTMLTextAreaElement>("#library-note");
  if (!field) return;
  run(async () => {
    await rpc("save", { word: c.word, meaning: c.meaning, note: field.value });
    await sync();
    message("笔记已保存");
  });
}
function inspector(c: Card) {
  return html`<aside class="inspector">
    <div class="row">
      <span class="kicker">词条详情</span
      ><button
        class="ws-btn quiet square push"
        aria-label="关闭详情"
        @click=${() => {
          activeWord = "";
          draw();
        }}
      >
        ${icon("x", 16)}
      </button>
    </div>
    <div class="entry-heading">
      <h2>${c.word}</h2>
      <button
        class="ws-btn quiet square"
        aria-label="朗读"
        @click=${() => speech(c.word)}
      >
        ${icon("volume", 17)}
      </button>
    </div>
    ${c.phonetic ? html`<small class="muted">/${c.phonetic}/</small>` : nothing}
    <p class="definition">${c.meaning || "尚无释义"}</p>
    ${englishFor(c.word)}
    <label class="field-label" for="library-note">学习笔记</label>
    <textarea
      id="library-note"
      class="ws-field"
      .value=${c.note}
      maxlength="4000"
      placeholder="添加你的笔记"
    ></textarea>
    <div class="row">
      <button class="ws-btn" @click=${() => saveNote(c)}>保存笔记</button>
    </div>
    <h3>阅读语境 <small>${c.contexts.length}</small></h3>
    ${
      c.contexts.length
        ? [...c.contexts].reverse().map(
            (s) =>
              html`<div class="passage">
                <p>${sentence(s.text, c.word)}</p>
                <small
                  >${s.url ? html`<a href=${s.url} target="_blank" rel="noreferrer">${s.title || site(s)} ${icon("external", 11)}</a>` : s.title}
                  · ${dayLabel(s.at)}</small
                >
              </div>`,
          )
        : html`<p class="micro">阅读中遇到这个词时，会在这里留下原句。</p>`
    }
    <div class="danger-row">
      ${
        confirmDelete
          ? html`<span class="micro">移除词条和已保存的语境？</span
              ><button
                class="ws-btn danger"
                @click=${() =>
                  run(async () => {
                    await rpc("remove", { word: c.word });
                    activeWord = "";
                    confirmDelete = false;
                    await sync();
                    message("词条已移除");
                  })}
              >
                确认移除</button
              ><button
                class="ws-btn quiet"
                @click=${() => {
                  confirmDelete = false;
                  draw();
                }}
              >
                取消
              </button>`
          : html`<button
              class="ws-btn quiet danger"
              @click=${() => {
                confirmDelete = true;
                draw();
              }}
            >
              ${icon("trash", 15)} 移除词条
            </button>`
      }
    </div>
  </aside>`;
}
function csv() {
  const rows = [
    ["单词", "音标", "释义", "笔记", "语境", "来源", "收藏日期", "下次回顾"],
  ];
  for (const c of recent())
    rows.push([
      c.word,
      c.phonetic,
      c.meaning,
      c.note,
      c.contexts.map((s) => s.text).join("\n"),
      c.contexts.map((s) => s.url || s.title).join("\n"),
      new Date(c.created).toISOString(),
      new Date(c.due).toISOString(),
    ]);
  exportCSV(rows);
  message("已导出全部生词");
}
function library() {
  const chosen = state.cards.find((c) => c.word === activeWord);
  const items = recent().filter((c) => {
    const term = query.trim().toLowerCase();
    return (
      (filter === "all" ||
        (filter === "due" ? c.due <= Date.now() : !!c.note)) &&
      (!term ||
        [c.word, c.meaning, c.note].some((f) => f.toLowerCase().includes(term)))
    );
  });
  return html`${title("生词本", "查看收藏词条、原句和学习笔记。")}
    <div class="library-layout ${chosen ? "with-detail" : ""}">
      <section class="panel library-panel">
        <div class="library-tools">
          <input
            type="search"
            class="ws-field"
            placeholder="搜索单词、释义或笔记"
            aria-label="搜索生词"
            .value=${query}
            @input=${(e: InputEvent) => {
              query = (e.target as HTMLInputElement).value;
              limit = 60;
              draw();
            }}
          />
          <select
            aria-label="筛选词条"
            class="ws-field filter"
            .value=${filter}
            @change=${(e: Event) => {
              filter = (e.target as HTMLSelectElement).value;
              limit = 60;
              draw();
            }}
          >
            <option value="all">全部词条</option>
            <option value="due">待回顾</option>
            <option value="notes">有笔记</option>
          </select>
          <button class="ws-btn" ?disabled=${!state.cards.length} @click=${csv}>
            ${icon("download", 15)} 导出 CSV
          </button>
        </div>
        ${
          items.length
            ? html`<div class="word-table">
                  <div class="list-caption">
                    <span>单词 / 释义</span><span>语境</span>
                  </div>
                  ${items.slice(0, limit).map(
                    (c) =>
                      html`<button
                        class="word-row"
                        aria-pressed=${c.word === activeWord}
                        @click=${() => detail(c.word)}
                      >
                        <span
                          ><b>${c.word}</b
                          ><small
                            >${c.meaning.replaceAll("\n", " · ") || "暂无释义"}</small
                          ></span
                        ><span class="table-n"
                          >${c.contexts.length} ${icon("chevron", 13)}</span
                        >
                      </button>`,
                  )}
                </div>
                ${
                  items.length > limit
                    ? html`<button
                        class="ws-btn more"
                        @click=${() => {
                          limit += 60;
                          draw();
                        }}
                      >
                        显示更多
                      </button>`
                    : nothing
                }`
            : empty(
                state.cards.length ? "没有匹配的词条" : "生词本还是空的",
                state.cards.length
                  ? "换一个关键词或筛选条件。"
                  : "到工作台试读短文，选中英文单词并加入生词本。",
              )
        }
        <footer class="count-note">共 ${items.length} 个词条</footer>
      </section>
      ${chosen ? inspector(chosen) : nothing}
    </div>`;
}
function review() {
  const queue = due();
  const c = queue.find((c) => c.word === reviewWord) || queue[0];
  if (c && reviewWord !== c.word) {
    reviewWord = c.word;
    revealed = false;
  }
  return html`${title("回顾", "先回想词义，再根据记忆情况安排下一次复习。")}
  ${
    !c
      ? html`<section class="panel">
          ${empty(sessionCount ? "本轮回顾完成" : "目前没有待回顾的词", sessionCount ? "本轮已回顾 " + sessionCount + " 个单词。" : state.cards.length ? "到期的词会自动出现在这里。" : "先在阅读时收藏一个想记住的词。", html`<button class="ws-btn" @click=${() => go("library")}>打开生词本</button>`)}
        </section>`
      : html` <section class="panel review-card">
          <div class="row">
            <span class="kicker">语境回顾</span
            ><span class="micro push">还剩 ${queue.length} 个</span>
          </div>
          <div class="review-heading">
            <h2>${c.word}</h2>
            <button
              class="ws-btn quiet square"
              aria-label="朗读"
              @click=${() => speech(c.word)}
            >
              ${icon("volume")}
            </button>
          </div>
          ${c.contexts.length ? html`<blockquote class="review-context">${sentence(c.contexts.at(-1)!.text, c.word)}</blockquote>` : nothing}
          ${
            revealed
              ? html`<p class="definition">${c.meaning || "未记录释义"}</p>
                  ${englishFor(c.word)}
                  ${c.note ? html`<p class="micro">笔记 · ${c.note}</p>` : nothing}
                  <div class="row">
                    <button
                      class="ws-btn"
                      ?disabled=${reviewBusy}
                      @click=${() => grade(c, false)}
                    >
                      还不熟 · 10 分钟后</button
                    ><button
                      class="ws-btn primary"
                      ?disabled=${reviewBusy}
                      @click=${() => grade(c, true)}
                    >
                      ${icon("check", 16)} 记住了
                    </button>
                  </div>`
              : html`<button
                  class="ws-btn primary"
                  @click=${() => {
                    revealed = true;
                    draw();
                  }}
                >
                  ${icon("eye", 16)} 显示释义
                </button>`
          }
        </section>`
  }`;
}
function grade(c: Card, known: boolean) {
  if (reviewBusy) return;
  reviewBusy = true;
  draw();
  run(async () => {
    try {
      await rpc("rate", { word: c.word, known });
      sessionCount++;
      reviewWord = "";
      revealed = false;
      await sync();
    } finally {
      reviewBusy = false;
      draw();
    }
  });
}
async function patch(p: Partial<Prefs>) {
  await rpc("prefs", { patch: p });
  await sync();
}
function toggle(
  label: string,
  sub: string,
  key: "mark" | "select" | "family" | "hover",
) {
  return html`<div class="setting-row">
    <div><strong>${label}</strong><small>${sub}</small></div>
    <button
      role="switch"
      class="switch"
      aria-label=${label}
      aria-checked=${state.prefs[key]}
      @click=${() => run(() => patch({ [key]: !state.prefs[key] }))}
    ></button>
  </div>`;
}
function choice(
  label: string,
  key: "theme" | "tint" | "englishSource",
  items: [string, string][],
) {
  return html`<label class="setting-row"
    ><strong>${label}</strong
    ><select
      class="ws-field"
      aria-label=${label}
      .value=${state.prefs[key]}
      @change=${(e: Event) => run(() => patch({ [key]: (e.target as HTMLSelectElement).value }))}
    >
      ${items.map(([v, t]) => html`<option value=${v} ?selected=${v === state.prefs[key]}>${t}</option>`)}
    </select></label
  >`;
}
function slider(
  label: string,
  key: "size" | "opacity" | "hoverDelay",
  min: number,
  max: number,
  unit: string,
) {
  return html`<label class="setting-row"
    ><strong>${label}</strong
    ><span class="row"
      ><input
        type="range"
        min=${min}
        max=${max}
        step=${key === "hoverDelay" ? 50 : 1}
        .value=${String(state.prefs[key])}
        @change=${(e: Event) => run(() => patch({ [key]: Number((e.target as HTMLInputElement).value) }))}
      /><span class="measurement">${state.prefs[key]}${unit}</span></span
    ></label
  >`;
}
async function setAI(e: SubmitEvent) {
  e.preventDefault();
  error = "";
  const form = new FormData(e.target as HTMLFormElement);
  const next = {
    base: apiURL(String(form.get("base"))),
    key: String(form.get("key") || "").trim(),
    model: String(form.get("model") || "").trim(),
  };
  if (
    next.model &&
    !(await chrome.permissions.request({
      origins: [new URL(next.base).origin + "/*"],
    }))
  )
    throw Error("没有获得该接口的访问权限，配置尚未保存。");
  await rpc("setAI", { ai: next });
  ai = next;
  await sync();
  message("AI 设置已保存");
}
async function setTranslator(e: SubmitEvent) {
  e.preventDefault();
  error = "";
  const form = new FormData(e.target as HTMLFormElement);
  const base = String(form.get("base") || "").trim();
  const next = {
    base: base ? apiURL(base) : "",
    key: base ? String(form.get("key") || "").trim() : "",
  };
  if (
    next.base &&
    !(await chrome.permissions.request({
      origins: [new URL(next.base).origin + "/*"],
    }))
  )
    throw Error("没有获得该服务的访问权限，配置尚未保存。");
  await rpc("setTranslator", { translator: next });
  translator = next;
  message("翻译设置已保存");
}
async function setOxford(e: SubmitEvent) {
  e.preventDefault();
  const fields = new FormData(e.target as HTMLFormElement);
  const config = {
    id: String(fields.get("id") || "").trim(),
    key: String(fields.get("key") || "").trim(),
    sandbox: fields.get("environment") === "sandbox",
  };
  if (!!config.id !== !!config.key)
    throw Error("请同时填写 App ID 和 App Key。");
  if (
    config.id &&
    !(await chrome.permissions.request({
      origins: [oxfordHost(config.sandbox) + "/*"],
    }))
  )
    throw Error("未获得访问牛津接口的权限。");
  await rpc("setOxford", { config });
  oxford = config;
  savedEnglishKey = "";
  message("牛津设置已保存");
}
function settings() {
  const p = state.prefs;
  return html`${title("设置", "调整网页划词、高亮样式与可选的 AI 服务。")}
    <div class="settings-grid">
      <section class="panel settings-block">
        <h2>网页阅读</h2>
        ${toggle("网页划词", "选中英文单词时显示释义卡片。", "select")}
        ${toggle("悬停查词", "将鼠标停在网页或 PDF 的英文单词上即可查词。", "hover")}
        ${p.hover ? slider("悬停延时", "hoverDelay", 150, 1200, " ms") : nothing}
        ${toggle("生词高亮", "在其他文章中标记收藏词并保存新语境。", "mark")}
        ${toggle("匹配词形", "包括常见屈折变化和部分派生词。", "family")}
      </section>
      <section class="panel settings-block">
        <h2>外观</h2>
        ${choice("显示模式", "theme", [
          ["system", "跟随系统"],
          ["light", "浅色"],
          ["dark", "深色"],
        ])}
        ${choice("高亮颜色", "tint", [
          ["mint", "薄荷绿"],
          ["amber", "琥珀黄"],
          ["blue", "湖蓝色"],
        ])}
        ${slider("高亮不透明度", "opacity", 10, 85, "%")}${slider("释义字号", "size", 12, 22, " px")}
        <div class="preview-line">
          Reading gives a word
          <strong
            style=${"background:rgba(" + { mint: "101,191,161", amber: "244,183,66", blue: "102,167,234" }[p.tint] + "," + p.opacity / 100 + ");font-size:" + p.size + "px"}
            >context</strong
          >.
        </div>
      </section>
      <section class="panel settings-block ai-settings">
        <h2>英英词典</h2>
        ${choice("默认英英词典", "englishSource", Object.entries(englishSources))}
        <p class="micro">
          WordNet 和韦氏历史版可离线查询。选择 Oxford Dictionaries
          后，查询的单词会发送至牛津。
        </p>
        <details class="oxford-config">
          <summary>牛津 API 凭据</summary>
          ${
            servicesLoaded
              ? html`<form
                  @submit=${(e: SubmitEvent) => run(() => setOxford(e))}
                >
                  <label
                    >接口环境<select class="ws-field" name="environment">
                      <option value="production" ?selected=${!oxford.sandbox}>
                        正式接口
                      </option>
                      <option value="sandbox" ?selected=${oxford.sandbox}>
                        试用沙盒
                      </option>
                    </select></label
                  >
                  <div class="ai-pair">
                    <label
                      >App ID<input
                        class="ws-field"
                        name="id"
                        .value=${oxford.id}
                    /></label>
                    <label
                      >App Key<input
                        class="ws-field"
                        name="key"
                        type="password"
                        autocomplete="off"
                        .value=${oxford.key}
                    /></label>
                  </div>
                  <div class="row">
                    <button class="ws-btn" type="submit">保存牛津设置</button
                    ><a
                      href="https://developer.oxforddictionaries.com/"
                      rel="noreferrer"
                      target="_blank"
                      >获取 API 凭据</a
                    >
                  </div>
                </form>`
              : nothing
          }
        </details>
      </section>
      <section class="panel settings-block ai-settings">
        <h2>AI 辅助</h2>
        <p class="micro">
          点击词卡里的 AI 按钮时，单词和当前例句会发送到所填的 OpenAI 兼容接口。
        </p>
        ${
          servicesLoaded
            ? html`<form @submit=${(e: SubmitEvent) => run(() => setAI(e))}>
                <label
                  >接口地址<input
                    name="base"
                    class="ws-field"
                    required
                    type="url"
                    .value=${ai.base}
                /></label>
                <div class="ai-pair">
                  <label
                    >模型名称<input
                      name="model"
                      class="ws-field"
                      placeholder="留空以关闭 AI"
                      .value=${ai.model}
                  /></label>
                  <label
                    >API Key<input
                      name="key"
                      class="ws-field"
                      type="password"
                      autocomplete="off"
                      placeholder="本机服务可留空"
                      .value=${ai.key}
                  /></label>
                </div>
                <div>
                  <button class="ws-btn primary" type="submit">
                    保存 AI 设置
                  </button>
                </div>
              </form>`
            : html`<p class="micro">读取配置中…</p>`
        }
      </section>
      <section class="panel settings-block ai-settings">
        <h2>在线翻译</h2>
        <p class="micro">
          词卡中的在线翻译默认使用 MyMemory。填写 LibreTranslate
          的服务地址即可切换，留空可恢复默认。
        </p>
        ${
          servicesLoaded
            ? html`<form
                @submit=${(e: SubmitEvent) => run(() => setTranslator(e))}
              >
                <div class="ai-pair">
                  <label
                    >LibreTranslate 地址<input
                      name="base"
                      class="ws-field"
                      type="url"
                      placeholder="如 https://translate.example.com"
                      .value=${translator.base}
                  /></label>
                  <label
                    >翻译服务密钥<input
                      name="key"
                      class="ws-field"
                      type="password"
                      autocomplete="off"
                      placeholder="按服务要求填写"
                      .value=${translator.key}
                  /></label>
                </div>
                <div>
                  <button class="ws-btn" type="submit">保存翻译设置</button>
                </div>
              </form>`
            : nothing
        }
      </section>
    </div>`;
}
function draw() {
  if (!state) {
    render(html`<div class="empty">${error || "正在打开工作台…"}</div>`, root);
    return;
  }
  render(
    html`<header class="topbar">
        <div class="brand">${brand()}</div>
        <button
          class="ws-btn quiet mobile-toggle"
          @click=${() => {
            menu = !menu;
            draw();
          }}
        >
          导航</button
        ><span class="top-label">英语阅读工作台</span>
      </header>
      <div class="layout">
        <aside class="sidebar ${menu ? "open" : ""}">
          <nav aria-label="主导航">
            ${nav("home", "home")}${nav("library", "book")}${nav("review", "repeat")}<button
              class="nav"
              @click=${() => run(() => rpc("open", { page: "reader" }))}
            >
              ${icon("file")}<span>PDF 阅读</span>
            </button>
          </nav>
          <footer>${nav("settings", "settings")}</footer>
        </aside>
        <main class="workspace">
          <div class="content">
            ${
              error
                ? html`<div role="alert" class="error row">
                    ${error}<button
                      class="ws-btn quiet square push"
                      aria-label="关闭提示"
                      @click=${() => {
                        error = "";
                        draw();
                      }}
                    >
                      ${icon("x", 15)}
                    </button>
                  </div>`
                : nothing
            }
            ${page === "home" ? home() : page === "library" ? library() : page === "review" ? review() : settings()}
          </div>
        </main>
      </div>
      ${notice ? html`<div class="toast" role="status">${icon("check", 16)} ${notice}</div>` : nothing}`,
    root,
  );
  const trial = root.querySelector<HTMLElement>("#trial-text");
  if (trial !== readingRoot) {
    homeReader?.dispose();
    homeReader = undefined;
    readingRoot = trial;
    if (trial)
      homeReader = installReading(trial, () => ({
        title: "词点 · 试读短文",
        url: "",
      }));
  }
}
window.addEventListener("hashchange", () => {
  page = route();
  error = "";
  menu = false;
  revealed = false;
  reviewWord = "";
  sessionCount = 0;
  draw();
  run(sync);
  if (page === "settings") run(loadServices);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    Object.keys(changes).some((k) => k.startsWith("word:") || k === "prefs")
  )
    run(sync);
});
window.addEventListener("focus", () => run(sync));
draw();
run(sync);
if (page === "settings") run(loadServices);
