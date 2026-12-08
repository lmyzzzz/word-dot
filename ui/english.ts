import { html, nothing } from "lit";
import { englishSources, rpc } from "../lib/types";
import type { EnglishSource, EnglishResult, Sense } from "../lib/types";

export class EnglishPanel {
  private request = 0;
  private word = "";
  private provider: EnglishSource = "wordnet";
  private result?: EnglishResult;
  private error = "";
  private expanded = false;
  constructor(private redraw: () => void) {}
  clear() {
    ++this.request;
    this.word = "";
    this.result = undefined;
    this.error = "";
    this.expanded = false;
  }
  async open(word: string, source: EnglishSource) {
    const seq = ++this.request;
    this.word = word;
    this.provider = source;
    this.result = undefined;
    this.error = "";
    this.expanded = false;
    try {
      const data = await rpc<EnglishResult>("english", { word, source });
      if (seq === this.request) this.result = data;
    } catch (error) {
      if (seq === this.request) this.error = (error as Error).message;
    } finally {
      if (seq === this.request) this.redraw();
    }
  }
  private sense([pos, definition, example]: Sense) {
    return html`<li>
      ${pos ? html`<span class="en-pos">${pos}</span>` : nothing}${definition}${example ? html`<small class="en-example">${example}</small>` : nothing}
    </li>`;
  }
  render() {
    const senses = this.result?.senses || [];
    return html`<section class="english-block" aria-label="英英释义">
      <div class="en-head">
        <strong>英英释义</strong
        ><select
          class="en-source"
          aria-label="英英词典"
          @change=${(e: Event) => {
            void this.open(
              this.word,
              (e.target as HTMLSelectElement).value as EnglishSource,
            );
            this.redraw();
          }}
        >
          ${Object.entries(englishSources).map(([id, label]) => html`<option value=${id} ?selected=${this.provider === id}>${label}</option>`)}
        </select>
      </div>
      ${
        this.error
          ? html`<p class="micro" role="status">
              ${this.error}
              <button
                class="inline-action"
                @click=${() => {
                  void this.open(this.word, this.provider);
                  this.redraw();
                }}
              >
                重试
              </button>
            </p>`
          : !this.result
            ? html`<p class="micro" role="status">正在查词…</p>`
            : senses.length
              ? html`${this.result.lemma !== this.word ? html`<small class="micro">词典原形 · ${this.result.lemma}</small>` : nothing}
                  <ol class="en-senses" lang="en">
                    ${(this.expanded ? senses : senses.slice(0, 2)).map((s) => this.sense(s))}
                  </ol>
                  ${
                    senses.length > 2
                      ? html`<button
                          class="inline-action en-more"
                          aria-expanded=${this.expanded}
                          @click=${() => {
                            this.expanded = !this.expanded;
                            this.redraw();
                          }}
                        >
                          ${this.expanded ? "收起" : "查看全部 " + senses.length + " 个义项"}
                        </button>`
                      : nothing
                  }`
              : html`<p class="micro">这部词典未收录该词，可切换其他词典。</p>`
      }
      ${this.provider==="oxford"?html`<a class="micro" href=${"https://www.oxfordlearnersdictionaries.com/search/english/?q="+encodeURIComponent(this.word)} target="_blank" rel="noreferrer">在牛津学习词典网站查阅 ↗</a>`:nothing}
    </section>`;
  }
}
