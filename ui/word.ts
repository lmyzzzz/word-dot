import { html, nothing } from "lit";
import { icon } from "./icons";
import { EnglishPanel } from "./english";
import type { EnglishSource } from "../lib/types";
import { normalize, rpc } from "../lib/types";
import type { Source, Card, Entry, AIAction } from "../lib/types";

export interface LookupResult {
  entry: Entry;
  englishSource: EnglishSource;
  card?: Card;
}
export interface WordOptions {
  source?: Source;
  savedWord?: string;
  aiReady: boolean;
  onUpdate?: (card: Card) => void;
  close?: () => void;
}
export function sentence(text: string, word: string) {
  const found = text.toLowerCase().indexOf(word.toLowerCase());
  if (found < 0) return text;
  return html`${text.slice(0, found)}<b>${text.slice(found, found + word.length)}</b>${text.slice(found + word.length)}`;
}
export function speech(word: string) {
  if (!window.speechSynthesis) return;
  const request = new SpeechSynthesisUtterance(word);
  request.lang = "en-US";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(request);
}
export class WordPanel {
  private value?: LookupResult;
  private loading = true;
  private error = "";
  private meaning = "";
  private note = "";
  private busy = "";
  private result = "";
  private provider = "";
  private sequence = 0;

  private english: EnglishPanel;
  constructor(private redraw: () => void) {
    this.english = new EnglishPanel(redraw);
  }
  private word = "";
  private options: WordOptions = { aiReady: false };
  async open(raw: string, options: WordOptions) {
    const seq = ++this.sequence;
    this.word = normalize(raw);
    this.options = options;
    this.english.clear();
    this.value = undefined;
    this.error = "";
    this.note = "";
    this.meaning = "";
    this.busy = "";
    this.result = "";
    this.provider = "";
    this.loading = true;
    this.redraw();
    try {
      const value = await rpc<LookupResult>("lookup", {
        word: this.word,
        savedWord: options.savedWord,
      });
      if (seq !== this.sequence) return;
      this.value = value;
      void this.english.open(this.word, value.englishSource);
      this.meaning = value.card?.meaning ?? value.entry.meaning;
      this.note = value.card?.note || "";
    } catch (e) {
      if (seq === this.sequence) this.error = (e as Error).message;
    } finally {
      if (seq === this.sequence) {
        this.loading = false;
        this.redraw();
      }
    }
  }
  async run(
    job: string,
    callback: () => Promise<unknown>,
    onSuccess: (r: unknown) => void,
  ) {
    if (this.busy) return;
    const seq = this.sequence;
    this.busy = job;
    this.error = "";
    this.redraw();
    try {
      const value = await callback();
      if (seq === this.sequence) onSuccess(value);
    } catch (e) {
      if (seq === this.sequence) this.error = (e as Error).message;
    } finally {
      if (seq === this.sequence) {
        this.busy = "";
        this.redraw();
      }
    }
  }
  private save() {
    if (!this.value) return;
    void this.run(
      "save",
      () =>
        rpc("save", {
          word: this.value?.card?.word || this.value?.entry.word,
          meaning: this.meaning,
          note: this.note,
          source: this.options.source,
        }),
      (value) => {
        this.value!.card = value as Card;
        this.options.onUpdate?.(value as Card);
      },
    );
  }
  private translate() {
    void this.run(
      "translate",
      () => rpc("translate", { word: this.word }),
      (value) => {
        const result = value as { meaning: string; provider: string };
        this.meaning = result.meaning;
        this.provider = result.provider;
      },
    );
  }
  private ai(action: AIAction) {
    this.result = "";
    void this.run(
      action,
      () =>
        rpc("ai", {
          action,
          word: this.word,
          context: this.options.source?.text || "",
        }),
      (value) => {
        this.result = String(value);
      },
    );
  }
  render() {
    if (this.loading)
      return html`<div class="word-state" role="status">
        正在查找本地词典…
      </div>`;
    if (!this.value)
      return html`<div class="word-state">
        <p class="error" role="alert">${this.error}</p>
      </div>`;
    const { entry, card } = this.value;
    return html`<section class="word-body" aria-label="词义和笔记">
      <div>
        <h2 class="word-title">
          <strong>${this.word}</strong
          ><button
            class="ws-btn quiet square"
            title="朗读"
            aria-label="朗读"
            @click=${() => speech(this.word)}
          >
            ${icon("volume", 16)}
          </button>
          ${card ? html`<span class="chip push">${icon("check", 12)} 已收藏</span>` : nothing}
        </h2>
        ${entry.phonetic || entry.word !== this.word ? html`<p class="pronounce">${entry.phonetic ? "/" + entry.phonetic.replace(/^\/|\/$/g, "") + "/" : ""} ${entry.word !== this.word ? " · 原形 " + entry.word : ""}</p>` : nothing}
      </div>
      <div class="gloss" data-status="meaning">
        ${this.meaning || "本地词典暂无释义。"}
      </div>
      <div class="row micro">
        ${this.provider || "英汉词典"}<button
          class="inline-action push"
          ?disabled=${!!this.busy}
          @click=${() => this.translate()}
        >
          ${this.busy === "translate" ? "正在翻译…" : "在线翻译"}
        </button>
      </div>
      ${this.english.render()}
      ${this.options.source?.text ? html`<blockquote class="word-context">${sentence(this.options.source.text, this.word)}</blockquote>` : nothing}
      <div>
        <label class="note-label" for="word-note">学习笔记</label>
        <textarea
          id="word-note"
          class="ws-field"
          placeholder="记下搭配、联想或你的理解…"
          maxlength="4000"
          .value=${this.note}
          @input=${(e: InputEvent) => {
            this.note = (e.target as HTMLTextAreaElement).value;
          }}
        ></textarea>
      </div>
      ${
        this.options.aiReady
          ? html`<section class="ai-block">
              <div class="row">
                <span class="micro">${icon("spark", 13)} AI</span
                >${(["解释", "翻译", "辨析"] as const).map((action) => html`<button class="ws-btn quiet" ?disabled=${!!this.busy} @click=${() => this.ai(action)}>${this.busy === action ? "处理中…" : action}</button>`)}
              </div>
              ${this.result ? html`<p class="ai-result" role="status">${this.result}</p>` : nothing}
            </section>`
          : nothing
      }
      ${this.error ? html`<p class="error" role="alert">${this.error}</p>` : nothing}
      <div class="word-foot">
        <span class="micro"
          >${this.meaning ? "释义与笔记保存在本机" : "可先记录笔记"}</span
        >
        <button
          class="ws-btn primary"
          ?disabled=${!!this.busy}
          @click=${() => this.save()}
        >
          ${icon(card ? "check" : "bookmark", 16)}
          ${this.busy === "save" ? "正在保存…" : card ? "保存笔记" : "加入生词本"}
        </button>
      </div>
    </section>`;
  }
}
