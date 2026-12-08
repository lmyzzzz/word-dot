import { lemmaFor } from "./dictionary";
import { englishSources, normalize, oxfordHost, validWord } from "./types";
import type {
  EnglishResult,
  EnglishSource,
  Sense,
  OxfordConfig,
} from "./types";

type LocalSource = Exclude<EnglishSource, "oxford">;
type Shard = Record<string, Sense[]>;
const shards = new Map<string, Promise<Shard>>();
async function shard(source: LocalSource, word: string) {
  const key = source + "/" + word.charAt(0);
  let pending = shards.get(key);
  if (pending) {
    shards.delete(key);
    shards.set(key, pending);
    return pending;
  }
  pending = fetch(chrome.runtime.getURL("english/" + key + ".json.gz"))
    .then(async (r) => {
      if (!r.ok || !r.body)
        throw Error("英英词典读取失败，请重新加载扩展后重试。");
      return (await new Response(
        r.body.pipeThrough(new DecompressionStream("gzip")),
      ).json()) as Shard;
    })
    .catch((e) => {
      shards.delete(key);
      throw e;
    });
  shards.set(key, pending);
  if (shards.size > 6) shards.delete(shards.keys().next().value!);
  return pending;
}
export async function oxfordConfig(): Promise<OxfordConfig> {
  const { oxford } = await chrome.storage.local.get<{ oxford: OxfordConfig }>(
    "oxford",
  );
  return oxford || { id: "", key: "", sandbox: false };
}
interface OxfordSense {
  definitions?: string[];
  shortDefinitions?: string[];
  examples?: { text: string }[];
  subsenses?: OxfordSense[];
}
interface OxfordResponse {
  results?: {
    word?: string;
    lexicalEntries?: {
      lexicalCategory?: { text: string };
      entries?: { senses?: OxfordSense[] }[];
    }[];
  }[];
}
async function oxfordLookup(
  word: string,
  settings: OxfordConfig,
): Promise<EnglishResult> {
  if (!settings.id || !settings.key)
    throw Error("请先在设置中填写牛津 App ID 和 App Key。");
  const host = oxfordHost(settings.sandbox);
  if (!(await chrome.permissions.contains({ origins: [host + "/*"] })))
    throw Error("请在设置中重新保存牛津凭据并允许访问该接口。");
  const response = await fetch(
    host +
      "/api/v2/entries/en-gb/" +
      encodeURIComponent(word) +
      "?fields=definitions%2Cexamples&strictMatch=false",
    {
      headers: {
        Accept: "application/json",
        app_id: settings.id,
        app_key: settings.key,
      },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    },
  );
  const result: EnglishResult = { lemma: word, senses: [] };
  if (response.status === 404) return result;
  if (response.status === 401 || response.status === 403)
    throw Error("牛津接口未授权，请检查凭据、订阅和正式或试用环境。");
  if (response.status === 429)
    throw Error("牛津查询额度已用尽或请求过于频繁。");
  if (!response.ok) throw Error("牛津接口返回 " + response.status + "。");
  const data = (await response.json()) as OxfordResponse;
  function collect(items: OxfordSense[], pos: string) {
    for (const sense of items) {
      for (const definition of sense.definitions ||
        sense.shortDefinitions ||
        []) {
        result.senses.push([pos, definition, sense.examples?.[0]?.text]);
      }
      if (sense.subsenses) collect(sense.subsenses, pos);
    }
  }
  for (const entry of data.results || []) {
    for (const lexical of entry.lexicalEntries || []) {
      for (const item of lexical.entries || [])
        collect(item.senses || [], lexical.lexicalCategory?.text || "");
    }
  }
  return result;
}
export async function englishLookup(input: string, source: EnglishSource) {
  const word = normalize(input);
  if (!validWord(word) || !Object.hasOwn(englishSources, source))
    throw Error("无效的单词或词典。");
  const base = await lemmaFor(word);
  if (source === "oxford") {
    const config = await oxfordConfig();
    const direct = await oxfordLookup(word, config);
    if (direct.senses.length || base === word) return direct;
    return oxfordLookup(base, config);
  }
  for (const lemma of new Set([word, base])) {
    const table = await shard(source, lemma);
    if (Object.hasOwn(table, lemma))
      return { lemma, senses: table[lemma] || [] };
  }
  return { lemma: word, senses: [] };
}
