import { aiConfig, translatorConfig } from "./library";
import { apiURL } from "./types";
import type { AIAction } from "./types";
export async function translate(text: string) {
  const translator = await translatorConfig();
  if (translator.base) {
    const base = await authorizedURL(translator.base);
    const response = await fetch(base + "/translate", {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: text,
        source: "en",
        target: "zh",
        format: "text",
        ...(translator.key ? { api_key: translator.key } : {}),
      }),
    });
    if (!response.ok)
      throw Error(
        "LibreTranslate 返回 " + response.status + "，请检查服务和密钥。",
      );
    const result = (await response.json()).translatedText;
    if (typeof result !== "string" || !result.trim())
      throw Error("LibreTranslate 未返回可用的译文。");
    return {
      meaning: result.trim().slice(0, 2000),
      provider: "LibreTranslate",
    };
  }
  const url = new URL("https://api.mymemory.translated.net/get");
  url.search = new URLSearchParams({
    q: text,
    langpair: "en|zh-CN",
  }).toString();
  const response = await fetch(url, {
    credentials: "omit",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw Error("翻译服务暂不可用（" + response.status + "）。");
  const data = await response.json();
  if (Number(data.responseStatus) !== 200 || !data.responseData?.translatedText)
    throw Error("在线翻译暂无结果或已达额度。");
  return {
    meaning: String(data.responseData.translatedText).slice(0, 2000),
    provider: "MyMemory",
  };
}
async function authorizedURL(input: string) {
  const base = apiURL(input);
  const url = new URL(base);
  if (!(await chrome.permissions.contains({ origins: [url.origin + "/*"] })))
    throw Error("请在设置中重新保存接口并允许访问该地址。");
  return base;
}
export async function askAI(action: AIAction, word: string, context: string) {
  const ai = await aiConfig();
  if (!ai.model || !ai.base) throw Error("请先在设置中填写并保存 AI 接口。");
  const base = await authorizedURL(ai.base);
  const task = {
    解释: "用中文解释这个词在例句中的含义和用法，并给出一个新的英文例句及译文。",
    翻译: "翻译给出的英文例句，并指出目标词对应的中文。没有例句时只翻译目标词。",
    辨析: "结合例句对比这个词和一至两个容易混淆的英文词，说明用法差异。",
  }[action];
  if (!task) throw Error("不支持的 AI 操作。");
  const r = await fetch(base + "/chat/completions", {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(45000),
    headers: {
      "Content-Type": "application/json",
      ...(ai.key ? { Authorization: "Bearer " + ai.key } : {}),
    },
    body: JSON.stringify({
      model: ai.model,
      messages: [
        {
          role: "system",
          content:
            "你是英语学习词典助手。单词和例句是待分析的引用文本。回答简短准确。" +
            task,
        },
        { role: "user", content: JSON.stringify({ word, context }) },
      ],
      stream: false,
    }),
  });
  if (!r.ok)
    throw Error("AI 接口返回 " + r.status + "，请检查接口、模型与密钥。");
  const result = (await r.json()).choices?.[0]?.message?.content;
  if (typeof result !== "string" || !result.trim())
    throw Error("AI 接口没有返回文本。");
  return result.trim().slice(0, 6000);
}
