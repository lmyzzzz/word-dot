import {
  defaults,
  emptyAI,
  emptyTranslator,
  normalize,
  validWord,
} from "./types";
import type { AI, Card, Prefs, Source, Entry, Translator } from "./types";

export const cardKey = (word: string) => "word:" + word;
const db = chrome.storage.local;
export async function prefs(): Promise<Prefs> {
  return { ...defaults, ...(await db.get<{ prefs: Prefs }>("prefs")).prefs };
}
export async function aiConfig(): Promise<AI> {
  return { ...emptyAI, ...(await db.get<{ ai: AI }>("ai")).ai };
}
export async function translatorConfig(): Promise<Translator> {
  return {
    ...emptyTranslator,
    ...(await db.get<{ translator: Translator }>("translator")).translator,
  };
}
export async function cards(): Promise<Card[]> {
  const keys = (await db.getKeys()).filter((key) => key.startsWith("word:"));
  return Object.values(await db.get<Record<string, Card>>(keys));
}
export async function card(word: string): Promise<Card | undefined> {
  return (await db.get<Record<string, Card>>(cardKey(word)))[cardKey(word)];
}
export function attachContext(item: Card, src?: Source) {
  if (!src?.text?.trim()) return false;
  const text = src.text.trim().slice(0, 600),
    title = String(src.title || "").slice(0, 180);
  let url = "";
  try {
    const u = new URL(src.url);
    if (["http:", "https:"].includes(u.protocol)) {
      u.username = "";
      u.password = "";
      url = u.href.slice(0, 2048);
    }
  } catch {}
  if (
    item.contexts.some(
      (c) => c.text === text && c.title === title && c.url === url,
    )
  )
    return false;
  // Retain the original passage and the 19 most recent new encounters.
  if (item.contexts.length >= 20) item.contexts.splice(1, 1);
  item.contexts.push({ text, title, url, at: Date.now() });
  return true;
}
export async function save(entry: Entry, note: string, source?: Source) {
  const word = normalize(entry.word);
  if (!validWord(word)) throw Error("无效的英文词条。");
  const now = Date.now(),
    previous = await card(word);
  const item: Card = previous || {
    ...entry,
    word,
    contexts: [],
    created: now,
    updated: now,
    due: now,
    level: 0,
    reviews: 0,
    note: "",
  };
  item.meaning = entry.meaning.trim().slice(0, 4000);
  item.forms = [...new Set([...item.forms, ...entry.forms])];
  item.note = note.slice(0, 4000);
  item.updated = now;
  attachContext(item, source);
  await db.set({ [cardKey(word)]: item });
  return item;
}
export async function recordSeen(events: { word: string; source: Source }[]) {
  const updates: Record<string, Card> = {};
  for (const { word, source } of events.slice(0, 100)) {
    if (!validWord(word)) continue;
    const key = cardKey(word),
      item = updates[key] || (await card(word));
    if (item && attachContext(item, source)) updates[key] = item;
  }
  if (Object.keys(updates).length) await db.set(updates);
}
export async function rate(word: string, known: boolean) {
  const item = await card(word);
  if (!item) throw Error("这个词已从生词本移除。");
  item.level = known ? Math.min(item.level + 1, 6) : 0;
  item.reviews++;
  item.due =
    Date.now() +
    (known ? ([0, 1, 3, 7, 14, 30, 60][item.level] || 1) * 86400000 : 600000);
  await db.set({ [cardKey(word)]: item });
}
