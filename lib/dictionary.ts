import type { Entry } from "./types";
import { normalize, validWord } from "./types";
type Row = [string, string, string[]];
type Shard = [Record<string, Row>, Record<string, string>];
const cache = new Map<string, Promise<Shard>>();
const derivations = [
  "act action active activity actively",
  "adapt adaptable adaptation adaptive",
  "argue argument argumentative",
  "arrange arrangement rearrange",
  "appear appearance disappear disappearance",
  "apply applicant application applicable",
  "believe belief believable unbelievable",
  "collect collection collector collectible",
  "communicate communication communicator communicative",
  "compare comparison comparable comparative",
  "compete competition competitor competitive",
  "create creation creator creative creativity",
  "decide decision decisive indecisive",
  "define definition definite redefine",
  "develop development developer developmental",
  "differ difference different differently differentiate",
  "educate education educator educational",
  "employ employment employer employee unemployment unemployed",
  "enjoy enjoyment enjoyable",
  "establish establishment reestablish",
  "explain explanation explanatory",
  "explore exploration explorer exploratory",
  "form formation formal formally reform",
  "improve improvement",
  "inform information informative misinformation",
  "introduce introduction introductory",
  "invest investment investor",
  "learn learner relearn",
  "manage management manager manageable",
  "measure measurement measurable",
  "observe observation observer observant",
  "organize organization organizer organizational reorganize",
  "perform performance performer",
  "plan planner planning",
  "prefer preference preferable preferably",
  "produce product production producer productive productivity reproduce reproduction",
  "protect protection protector protective",
  "read reader readable readability reread",
  "reduce reduction",
  "reflect reflection reflective",
  "relate relation relationship relative relatively unrelated",
  "rely reliance reliable reliability unreliable",
  "require requirement",
  "respond response responsive respondent",
  "revise revision",
  "select selection selective selector",
  "sign signature signer signing",
  "solve solution solvable unresolved",
  "teach teacher teaching",
  "think thinker thoughtful thoughtless rethink",
  "translate translation translator translatable",
  "vary variation variable variety varied",
  "write writer writing rewrite rewritten",
];
const derivedFamilies = new Map<string, string[]>();
for (const group of derivations) {
  const words = group.split(" ");
  for (const word of words) derivedFamilies.set(word, words);
}
function get(letter: string) {
  let pending = cache.get(letter);
  if (!pending) {
    pending = fetch(chrome.runtime.getURL("dict/" + letter + ".json"))
      .then((r) => {
        if (!r.ok) throw Error("本地词典读取失败");
        return r.json() as Promise<Shard>;
      })
      .catch((e) => {
        cache.delete(letter);
        throw e;
      });
    cache.set(letter, pending);
  }
  return pending;
}
export async function lemmaFor(q: string) {
  const [, aliases] = await get(q.charAt(0));
  return (Object.hasOwn(aliases, q) ? aliases[q] : undefined) || q;
}
export async function lookup(raw: string): Promise<Entry> {
  const q = normalize(raw);
  if (!validWord(q)) throw Error("请选择或输入一个英文单词。");
  const [rows, aliases] = await get(q.charAt(0));
  const base = (Object.hasOwn(aliases, q) ? aliases[q] : undefined) || q;
  // Preserve a direct headword's meaning (e.g. "saw") while providing its inflected family.
  const word = Object.hasOwn(rows, q) ? q : base;
  const [dict] = word[0] === q[0] ? [rows] : await get(word.charAt(0));
  const row = Object.hasOwn(dict, word) ? dict[word] : undefined;
  const [baseRows] = base[0] === q[0] ? [rows] : await get(base.charAt(0));
  const inflections = Object.hasOwn(baseRows, base) ? baseRows[base]?.[2] : [];
  const derivation =
    derivedFamilies.get(word) || derivedFamilies.get(base) || [];
  const related = await Promise.all(
    derivation.map(async (member) => {
      const [table] = await get(member.charAt(0));
      return [
        member,
        ...(Object.hasOwn(table, member) ? table[member]?.[2] || [] : []),
      ];
    }),
  );
  const forms = [
    ...new Set([
      q,
      base,
      ...(row?.[2] || []),
      ...(inflections || []),
      ...related.flat(),
    ]),
  ].filter((v) => v !== word);
  return { word, phonetic: row?.[0] || "", meaning: row?.[1] || "", forms };
}
