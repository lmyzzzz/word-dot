"""Build the bundled dictionary from the pinned ECDICT CSV (path in argv[1])."""
import csv
import json
import re
import sys
from pathlib import Path
from collections import defaultdict

out = Path(__file__).resolve().parents[1] / "public" / "dict"
out.mkdir(exist_ok=True, parents=True)
groups = defaultdict(dict)
aliases = defaultdict(dict)
word_rule = re.compile(r"[a-z]+(?:['-][a-z]+)*$")
with open(sys.argv[1], encoding="utf-8-sig", newline="") as stream:
    for row in csv.DictReader(stream):
        word = row["word"].lower().strip()
        if not word_rule.fullmatch(word) or not row["translation"]:
            continue
        if not (row["tag"] or row["oxford"] == "1" or int(row["collins"] or 0) > 0
                or int(row["bnc"] or 0) > 0 or int(row["frq"] or 0) > 0):
            continue
        forms = []
        for item in row["exchange"].split("/"):
            code, _, val = item.partition(":")
            if code in {"p", "d", "i", "3", "s", "r", "t"} and word_rule.fullmatch(val):
                forms.append(val)
                aliases[val[0]].setdefault(val, word)
        values = [row["phonetic"], row["translation"].replace("\\n", "\n"), sorted(set(forms))]
        groups[word[0]].setdefault(word, values)
for key in groups:
    with (out / (key + ".json")).open("w", encoding="utf8") as f:
        json.dump([groups[key], aliases[key]], f, ensure_ascii=False, separators=(",", ":"))
print(f"{sum(map(len,groups.values())):,} headwords, {sum(map(len,aliases.values())):,} inflections")
