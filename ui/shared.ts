import { html } from "lit";
import { icon } from "./icons";
import { isDark } from "../lib/types";
import type { Mode } from "../lib/types";
const system = matchMedia("(prefers-color-scheme: dark)");
let current: Mode = "system";
export function theme(mode: Mode) {
  current = mode;
  document.documentElement.dataset.theme = isDark(mode) ? "dark" : "light";
}
system.addEventListener("change", () => theme(current));
export const brand = () =>
  html`<span class="brand-icon">${icon("sprout", 20)}</span
    ><strong class="brand-name">词点 <span lang="en">WordDot</span></strong>`;
export function empty(title: string, text: string, action: unknown = "") {
  return html`<div class="empty">
    <span class="tile-icon">${icon("sprout", 21)}</span>
    <h3>${title}</h3>
    <p>${text}</p>
    ${action}
  </div>`;
}
export function exportCSV(rows: string[][]) {
  const safe = (cell: string) => {
    if (/^[\u0000-\u0020]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(cell))
      cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  };
  const csv =
    "\ufeff" + rows.map((row) => row.map(safe).join(",")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "WordDot-生词本.csv";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
