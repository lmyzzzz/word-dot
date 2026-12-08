import { defineBackground } from "wxt/utils/define-background";
import {
  aiConfig,
  card,
  cardKey,
  cards,
  prefs,
  rate,
  recordSeen,
  save,
  translatorConfig,
} from "../lib/library";
import { lookup } from "../lib/dictionary";
import { englishLookup, oxfordConfig } from "../lib/english";
import { apiURL, normalize, validWord } from "../lib/types";
import { askAI, translate } from "../lib/network";

export default defineBackground(() => {
  void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  let writes = Promise.resolve<unknown>(undefined);
  function mutate<T>(fn: () => Promise<T>) {
    const op = writes.then(fn);
    writes = op.catch(() => undefined);
    return op;
  }
  async function notify() {
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs.map((t) =>
        t.id
          ? chrome.tabs
              .sendMessage(t.id, { type: "cidian:update" })
              .catch(() => {})
          : undefined,
      ),
    );
  }
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (!m || typeof m.type !== "string" || sender.id !== chrome.runtime.id)
      return;
    const own = sender.url?.startsWith(chrome.runtime.getURL(""));
    async function handle() {
      const word = normalize(String(m.word || ""));
      switch (m.type) {
        case "readerState":
          return {
            prefs: await prefs(),
            words: (await cards()).map(({ word, forms }) => ({ word, forms })),
            aiReady: !!(await aiConfig()).model,
          };
        case "lookup": {
          const e = await lookup(word);
          return {
            entry: e,
            englishSource: (await prefs()).englishSource,
            card: await card(
              m.savedWord && validWord(m.savedWord) ? m.savedWord : e.word,
            ),
          };
        }
        case "english":
          return englishLookup(word, m.source);
        case "save": {
          const result = await mutate(async () =>
            save(
              { ...(await lookup(word)), meaning: String(m.meaning || "") },
              String(m.note || ""),
              m.source,
            ),
          );
          void notify();
          return result;
        }
        case "seen":
          return mutate(() => recordSeen(m.events));
        case "translate":
          if (!validWord(word)) throw Error("无效的单词");
          return translate(word);
        case "ai":
          if (!validWord(word)) throw Error("无效的单词");
          return askAI(m.action, word, String(m.context || "").slice(0, 600));
        case "open": {
          const page =
            m.page === "reader"
              ? "reader.html"
              : "options.html#" +
                (["home", "library", "settings", "review"].includes(m.page)
                  ? m.page
                  : "home");
          return chrome.tabs.create({ url: chrome.runtime.getURL(page) });
        }
      }
      if (!own) throw Error("此操作需要在扩展内进行。");
      switch (m.type) {
        case "getOxford":
          return oxfordConfig();
        case "setOxford": {
          const settings = {
            id: String(m.config.id || "").trim(),
            key: String(m.config.key || "").trim(),
            sandbox: m.config.sandbox === true,
          };
          if (!!settings.id !== !!settings.key)
            throw Error("请同时填写 App ID 和 App Key。");
          await mutate(() => chrome.storage.local.set({ oxford: settings }));
          return;
        }
        case "snapshot":
          return {
            cards: await cards(),
            prefs: await prefs(),
            aiReady: !!(await aiConfig()).model,
          };
        case "prefs":
          await mutate(async () =>
            chrome.storage.local.set({
              prefs: { ...(await prefs()), ...m.patch },
            }),
          );
          void notify();
          return;
        case "rate":
          return mutate(() => rate(word, m.known === true));
        case "remove":
          await mutate(() => chrome.storage.local.remove(cardKey(word)));
          void notify();
          return;
        case "getAI":
          return aiConfig();
        case "getTranslator":
          return translatorConfig();
        case "setTranslator": {
          const { base, key } = m.translator;
          await mutate(() =>
            chrome.storage.local.set({
              translator: {
                base: base ? apiURL(base) : "",
                key: String(key).trim(),
              },
            }),
          );
          return;
        }
        case "setAI": {
          const { model, key } = m.ai;
          const base = apiURL(m.ai.base);
          await mutate(() =>
            chrome.storage.local.set({
              ai: {
                base,
                model: String(model).trim().slice(0, 180),
                key: String(key).trim(),
              },
            }),
          );
          void notify();
          return;
        }
        default:
          throw Error("未知操作");
      }
    }
    void handle().then(
      (data) => reply({ ok: true, data }),
      (e) => reply({ ok: false, error: e?.message || "操作失败，请重试。" }),
    );
    return true;
  });
});
