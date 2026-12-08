export type Mode = "system" | "light" | "dark";
export const englishSources = {
  wordnet: "Open English WordNet",
  webster: "Webster’s Unabridged",
  oxford: "Oxford Dictionaries",
} as const;
export type EnglishSource = keyof typeof englishSources;
export type Sense = [
  partOfSpeech: string,
  definition: string,
  example?: string,
];
export interface EnglishResult {
  lemma: string;
  senses: Sense[];
}
export interface OxfordConfig {
  id: string;
  key: string;
  sandbox: boolean;
}
export const oxfordHost = (sandbox: boolean) =>
  sandbox
    ? "https://od-api-sandbox.oxforddictionaries.com"
    : "https://od-api.oxforddictionaries.com";
export interface Prefs {
  hover: boolean;
  hoverDelay: number;
  englishSource: EnglishSource;
  select: boolean;
  mark: boolean;
  family: boolean;
  theme: Mode;
  tint: "mint" | "amber" | "blue";
  opacity: number;
  size: number;
}
export const defaults: Prefs = {
  hover: true,
  hoverDelay: 450,
  englishSource: "wordnet",
  select: true,
  mark: true,
  family: true,
  theme: "system",
  tint: "mint",
  opacity: 36,
  size: 15,
};
export interface Source {
  text: string;
  title: string;
  url: string;
  at: number;
}
export interface Entry {
  word: string;
  phonetic: string;
  meaning: string;
  forms: string[];
}
export interface Card extends Entry {
  note: string;
  contexts: Source[];
  created: number;
  updated: number;
  due: number;
  level: number;
  reviews: number;
}
export interface AI {
  base: string;
  model: string;
  key: string;
}
export const emptyAI: AI = {
  base: "https://api.openai.com/v1",
  model: "",
  key: "",
};
export interface Translator {
  base: string;
  key: string;
}
export const emptyTranslator: Translator = { base: "", key: "" };
export type AIAction = "解释" | "翻译" | "辨析";
export interface Snapshot {
  prefs: Prefs;
  cards: Card[];
  aiReady: boolean;
}
export function normalize(value: string) {
  return value.trim().toLowerCase().replace(/’/g, "'");
}
export const validWord = (s: string) =>
  /^[a-z]+(?:[-'][a-z]+)*$/.test(s) && s.length <= 64;
export function isDark(theme: Mode) {
  return (
    theme === "dark" ||
    (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
  );
}
export function dayLabel(t: number) {
  return new Date(t).toLocaleDateString("zh-CN", {
    month: "short",
    day: "numeric",
  });
}
export function site(s: Source) {
  if (s.url) {
    try {
      return new URL(s.url).hostname || s.title;
    } catch {}
  }
  return s.title || "手动查询";
}
export async function rpc<T>(
  type: string,
  fields: Record<string, unknown> = {},
): Promise<T> {
  const reply = await chrome.runtime.sendMessage({ type, ...fields });
  if (!reply?.ok)
    throw new Error(reply?.error || "扩展连接已断开，请刷新后重试。");
  return reply.data;
}
export function apiURL(base: string) {
  const url = new URL(base.trim());
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["127.0.0.1", "localhost"].includes(url.hostname))
    )
  )
    throw new Error("请输入 HTTPS 接口地址，或本机 HTTP 地址。");
  return url.href.replace(/\/+$/, "");
}
