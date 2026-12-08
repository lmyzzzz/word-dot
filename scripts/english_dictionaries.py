"""Build compressed English dictionary shards from upstream XML and original text.
Usage: python scripts/english_dictionaries.py oewn.xml.gz websters-source.zip
"""
import gzip
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "public" / "english"
WORD = re.compile(r"[a-z]+(?:[-'][a-z]+)*\Z")

def emit(source, contents):
    shards = defaultdict(dict)
    for word, senses in contents.items():
        if senses and WORD.fullmatch(word):
            shards[word[0]][word] = senses
    directory = OUT / source
    directory.mkdir(parents=True, exist_ok=True)
    for prefix, rows in shards.items():
        data = json.dumps(rows, separators=(",", ":"), ensure_ascii=False).encode()
        (directory / (prefix + ".json.gz")).write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    print(source, sum(map(len, shards.values())), "headwords")

def wordnet(path):
    entries = defaultdict(list)
    synsets = {}
    labels = {"n":"n.", "v":"v.", "a":"adj.", "s":"adj.", "r":"adv."}
    with gzip.open(path) as stream:
        for _, node in ET.iterparse(stream):
            if node.tag == "LexicalEntry":
                lemma = node.find("Lemma")
                word = lemma.get("writtenForm", "").lower()
                if WORD.fullmatch(word):
                    entries[word].extend(s.get("synset") for s in node.findall("Sense"))
                node.clear()
            elif node.tag == "Synset":
                text = node.findtext("Definition")
                if text:
                    row = [labels.get(node.get("partOfSpeech"), ""), text]
                    example = node.findtext("Example")
                    if example:
                        row.append(example)
                    synsets[node.get("id")] = row
                node.clear()
    emit("wordnet", {w:[synsets[k] for k in dict.fromkeys(ids) if k in synsets] for w, ids in entries.items()})

def webster(path):
    with zipfile.ZipFile(path) as archive:
        original = archive.read(next(n for n in archive.namelist() if n.endswith("/WebstersEnglishDictionary.txt")))
    text = original.decode("utf-8-sig").replace("\r\n","\n").split("Produced by Graham Lawrence",1)[1]
    chunks = re.split(r"(?m)^(?=[A-Z])[A-Z0-9][A-Z0-9' ;.,()/-]*$", text)
    headers = re.findall(r"(?m)^(?=[A-Z])[A-Z0-9][A-Z0-9' ;.,()/-]*$", text)
    entries = defaultdict(list)
    for heading, block in zip(headers, chunks[1:]):
        words = [w.lower().strip() for w in heading.split(";")]
        paragraphs = re.split(r"\n\s*\n",block.strip())
        if len(paragraphs) < 2:
            continue
        pos = re.search(r"(?<!\w)(v\.\s*[ti]\.|adv\.|adj\.|a\.|n\.|prep\.|conj\.|interj\.|pron\.)(?=\s|,|$)", paragraphs[0].split("Etym:")[0])
        label = ("adj." if pos and pos[1]=="a." else pos[1]) if pos else ""
        for paragraph in paragraphs[1:]:
            p = " ".join(paragraph.split())
            match = re.match(r"(?:Defn:\s*|\d+\.\s+)(.+)",p)
            if not match:
                continue
            sense = match[1].strip()
            if sense.startswith("Etym:") or not re.search(r"[a-z]{3}", sense):
                continue
            if len(sense)<18 and sense.startswith("("):
                continue
            for w in words:
                if WORD.fullmatch(w):
                    entry=[label,sense]
                    if entry not in entries[w]:
                        entries[w].append(entry)
    emit("webster", entries)

if __name__ == "__main__":
    wordnet(sys.argv[1])
    webster(sys.argv[2])

