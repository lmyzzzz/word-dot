import { html, render, nothing } from "lit";
import { getDocument, GlobalWorkerOptions, TextLayer } from "pdfjs-dist";
import workerURL from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  RenderTask,
} from "pdfjs-dist";
import "../../ui/base.css";
import "../../ui/marks.css";
import "./reader.css";
import { brand, theme } from "../../ui/shared";
import { icon } from "../../ui/icons";
import { installReading } from "../../lib/reading";
import { rpc } from "../../lib/types";
import type { Snapshot } from "../../lib/types";

GlobalWorkerOptions.workerSrc = workerURL;
const app = document.querySelector<HTMLElement>("#app")!;
app.innerHTML =
  '<header id="reader-bar"></header><main id="reader-main"><section id="reader-welcome"></section><div id="pdf-pages"></div></main>';
const bar = document.querySelector<HTMLElement>("#reader-bar")!;
const welcome = document.querySelector<HTMLElement>("#reader-welcome")!;
const pages = document.querySelector<HTMLElement>("#pdf-pages")!;
const layout = document.querySelector<HTMLElement>("#reader-main")!;
let fileName = "",
  source = "",
  error = "",
  loading = false,
  zoom = 100;
let pdf: PDFDocumentProxy | undefined, task: PDFDocumentLoadingTask | undefined;
let observer: IntersectionObserver | undefined;
let jumpTo = 1,
  currentPage = 1;
let version = 0,
  layoutVersion = 0;
let renders = new Set<RenderTask>(),
  layers = new Set<TextLayer>();
let queue: HTMLElement[] = [];
let activePaints = 0;
let firstPageNoText = false;
const requestURL = new URLSearchParams(location.search).get("url") || "";
const reader = installReading(pages, () => ({ title: fileName, url: source }));
async function refreshTheme() {
  theme((await rpc<Snapshot>("snapshot")).prefs.theme);
}
void refreshTheme().catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.prefs) void refreshTheme().catch(() => {});
});

function draw() {
  render(
    html`<div class="reader-brand row">${brand()}</div>
      ${
        pdf
          ? html`<div class="pdf-controls row">
              <button
                class="ws-btn quiet square"
                aria-label="上一页"
                @click=${() => go(currentPage - 1)}
                ?disabled=${currentPage <= 1}
              >
                ${icon("left", 16)}
              </button>
              <input
                class="ws-field page-num"
                type="number"
                min="1"
                max=${pdf.numPages}
                .value=${String(currentPage)}
                aria-label="页码"
                @change=${(e: Event) => go(Number((e.target as HTMLInputElement).value))}
              />
              / ${pdf.numPages}
              <button
                class="ws-btn quiet square"
                aria-label="下一页"
                @click=${() => go(currentPage + 1)}
                ?disabled=${currentPage >= pdf!.numPages}
              >
                ${icon("chevron", 16)}
              </button>
              <span class="control-sep"></span>
              <button
                class="ws-btn quiet square"
                aria-label="缩小"
                ?disabled=${zoom <= 50}
                @click=${() => changeZoom(-15)}
              >
                −
              </button>
              <button
                class="ws-btn quiet"
                aria-label="重置缩放"
                @click=${() => changeZoom(100 - zoom)}
              >
                ${zoom}%
              </button>
              <button
                class="ws-btn quiet square"
                aria-label="放大"
                ?disabled=${zoom >= 190}
                @click=${() => changeZoom(15)}
              >
                +
              </button>
            </div>`
          : nothing
      }
      <div class="row reader-actions">
        <label class="ws-btn ${pdf ? "" : "primary"}"
          >${icon("upload", 16)}<span>打开文件</span
          ><input
            class="file-input"
            type="file"
            accept="application/pdf,.pdf"
            aria-label="打开 PDF 文件"
            @change=${local}
        /></label>
        <button
          class="ws-btn quiet square"
          aria-label="阅读工作台"
          title="阅读工作台"
          @click=${() => void rpc("open", { page: "home" }).catch(report)}
        >
          ${icon("home", 18)}
        </button>
      </div>`,
    bar,
  );
  welcome.hidden = !!pdf && !error && !firstPageNoText;
  render(
    pdf
      ? html`${error ? html`<p class="error" role="alert">${error}</p>` : nothing}${firstPageNoText ? html`<p class="micro">首页没有可选文本。如果这是扫描版，请先为 PDF 添加文本层。</p>` : nothing}`
      : html`<div class="reader-empty">
          <span class="tile-icon">${icon("file", 23)}</span>
          <h1>PDF 阅读</h1>
          <p>打开 PDF，选中一个英文单词即可查词和记笔记。</p>
          ${
            loading
              ? html`<p class="micro" role="status">正在打开 ${fileName}…</p>`
              : html`<div class="row">
                  <label class="ws-btn primary"
                    >${icon("upload", 16)} 选择本机 PDF<input
                      class="file-input"
                      type="file"
                      accept="application/pdf,.pdf"
                      aria-label="选择本机 PDF"
                      @change=${local}
                  /></label>
                  ${requestURL ? html`<button class="ws-btn" @click=${() => void remote().catch(report)}>${icon("globe", 16)} 打开网页 PDF</button>` : nothing}
                </div>`
          }
          ${error ? html`<p class="error" role="alert">${error}</p>` : nothing}
        </div>`,
    welcome,
  );
}
function report(e: unknown) {
  error = (e as Error).message || String(e);
  draw();
}
function local(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) void read(file);
}
async function remote() {
  const url = new URL(requestURL);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("此链接不支持直接打开。可下载 PDF 后打开本机文件。");
  try {
    if (!(await chrome.permissions.request({ origins: [url.origin + "/*"] })))
      throw Error("未允许访问该 PDF 站点。");
  } catch {
    throw Error("无法访问该 PDF 站点。可下载后打开本机文件。");
  }
  await read(url.href);
}
async function downloadPDF(url: string) {
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    headers: {
      Accept: "application/pdf, application/octet-stream;q=0.9, */*;q=0.5",
    },
    signal: AbortSignal.timeout(45000),
  });
  if (response.status !== 200)
    throw Error("站点返回 " + response.status + "。可下载后打开本机文件。");
  return new Uint8Array(await response.arrayBuffer());
}
function cancelPaints() {
  ++layoutVersion;
  observer?.disconnect();
  queue = [];
  for (const r of renders) r.cancel();
  for (const l of layers) l.cancel();
  renders.clear();
  layers.clear();
}
async function read(input: File | string) {
  const token = ++version;
  cancelPaints();
  reader.close();
  pages.replaceChildren();
  if (task) void task.destroy().catch(() => {});
  pdf = undefined;
  task = undefined;
  firstPageNoText = false;
  source = typeof input === "string" ? input : "";
  fileName =
    typeof input === "string"
      ? new URL(input).pathname.split("/").at(-1) || "网页 PDF"
      : input.name;
  document.title = fileName + " · 词点 WordDot";
  loading = true;
  error = "";
  currentPage = 1;
  jumpTo = 1;
  draw();
  try {
    const data =
      typeof input === "string"
        ? await downloadPDF(input)
        : new Uint8Array(await input.arrayBuffer());
    if (token !== version) return;
    const assets = chrome.runtime.getURL("pdf-assets/");
    task = getDocument({
      data,
      cMapUrl: assets + "cmaps/",
      cMapPacked: true,
      standardFontDataUrl: assets + "standard_fonts/",
      wasmUrl: assets + "wasm/",
      iccUrl: assets + "iccs/",
    });
    const loaded = await task.promise;
    if (token !== version) return;
    pdf = loaded;
    await setPages();
  } catch (e) {
    if (token === version)
      error = "无法打开 PDF。" + ((e as Error).message || "");
  } finally {
    if (token === version) {
      loading = false;
      draw();
    }
  }
}
async function setPages() {
  if (!pdf) return;
  const document = pdf;
  const token = ++layoutVersion;
  const first = await document.getPage(1);
  if (token !== layoutVersion) return;
  const viewport = first.getViewport({ scale: zoom / 100 });
  const fragment = window.document.createDocumentFragment();
  for (let index = 1; index <= document.numPages; index++) {
    const box = window.document.createElement("section");
    box.className = "pdf-page";
    box.id = "page-" + index;
    box.dataset.page = String(index);
    box.setAttribute("aria-label", "第 " + index + " 页");
    box.style.width = viewport.width + "px";
    box.style.height = viewport.height + "px";
    fragment.append(box);
  }
  pages.replaceChildren(fragment);
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          const box = e.target as HTMLElement;
          observer?.unobserve(box);
          queue.push(box);
        }
      queue.sort(
        (a, b) =>
          Math.abs(Number(a.dataset.page) - currentPage) -
          Math.abs(Number(b.dataset.page) - currentPage),
      );
      drain(token, document);
    },
    { root: layout, rootMargin: "480px 0px" },
  );
  for (const box of pages.children) observer.observe(box);
  go(jumpTo);
}
function drain(token: number, doc: PDFDocumentProxy) {
  if (token !== layoutVersion) return;
  while (queue.length && activePaints < 3) {
    const box = queue.shift()!;
    activePaints++;
    void paint(box, token, doc)
      .catch((e) => {
        if (token === layoutVersion) report(e);
      })
      .finally(() => {
        activePaints--;
        if (token === layoutVersion) drain(token, doc);
        else if (pdf) drain(layoutVersion, pdf);
      });
  }
}
async function paint(box: HTMLElement, token: number, doc: PDFDocumentProxy) {
  const n = Number(box.dataset.page);
  const page = await doc.getPage(n);
  if (token !== layoutVersion) return;
  const viewport = page.getViewport({ scale: zoom / 100 });
  const pixelRatio = Math.max(
    0.2,
    Math.min(
      window.devicePixelRatio || 1,
      2,
      Math.sqrt(12000000 / (viewport.width * viewport.height)),
    ),
  );
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = Math.ceil(viewport.width * pixelRatio);
  canvas.height = Math.ceil(viewport.height * pixelRatio);
  const layer = document.createElement("div");
  layer.className = "textLayer";
  box.style.width = viewport.width + "px";
  box.style.height = viewport.height + "px";
  box.style.setProperty(
    "--total-scale-factor",
    String(viewport.scale * page.userUnit),
  );
  box.replaceChildren(canvas, layer);
  const drawing = page.render({
    canvas,
    viewport,
    transform: [pixelRatio, 0, 0, pixelRatio, 0, 0],
  });
  const text = new TextLayer({
    textContentSource: page.streamTextContent(),
    container: layer,
    viewport,
  });
  renders.add(drawing);
  layers.add(text);
  try {
    await Promise.all([drawing.promise, text.render()]);
    if (token !== layoutVersion) return;
    if (n === 1) {
      firstPageNoText = !layer.textContent?.trim();
      draw();
    }
    reader.refresh();
  } finally {
    renders.delete(drawing);
    layers.delete(text);
  }
}
function go(n: number) {
  if (!pdf || !Number.isFinite(n)) return;
  currentPage = jumpTo = Math.max(1, Math.min(pdf.numPages, Math.floor(n)));
  document
    .getElementById("page-" + currentPage)
    ?.scrollIntoView({ block: "start" });
  draw();
}
function changeZoom(delta: number) {
  const next = Math.max(50, Math.min(190, zoom + delta));
  if (next === zoom) return;
  zoom = next;
  jumpTo = currentPage;
  cancelPaints();
  reader.close();
  draw();
  void setPages().catch(report);
}
let pending = false;
layout.addEventListener("scroll", () => {
  if (pending || !pdf) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const y = layout.getBoundingClientRect().top + 26;
    const boxes = pages.children;
    let left = 0,
      right = boxes.length - 1;
    while (left < right) {
      const mid = (left + right) >> 1;
      if (boxes.item(mid)!.getBoundingClientRect().bottom < y) left = mid + 1;
      else right = mid;
    }
    const n = Number((boxes[left] as HTMLElement | undefined)?.dataset.page);
    if (n && n !== currentPage) {
      currentPage = n;
      draw();
    }
  });
});
draw();
