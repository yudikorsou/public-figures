// Makes names/wikidata.txt: people with a page in many language editions of Wikipedia, from Wikidata (CC0).
// It only writes that one file. The lists made by hand, closed.txt and famous.txt, are never changed by a script.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const FILE = new URL("../names/wikidata.txt", import.meta.url);
const MIN = Number(process.env.MIN_PAGES || 30);
const OLDEST = 1900;
const ENDPOINT = "https://query.wikidata.org/sparql";
// Wikimedia asks scripts to say who they are and where to find who runs them.
const AGENT = `public-figures/1.0 (https://github.com/${process.env.GITHUB_REPOSITORY || "yudikorsou/public-figures"}; monthly update of a public list) node/${process.versions.node}`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export const query = (from, to) => `SELECT ?p ?born ?en ?mul ?pen WHERE {
  hint:Query hint:optimizer "None".
  ?p wikibase:sitelinks ?n. hint:Prior hint:rangeSafe true.
  FILTER(?n >= ${from} && ?n < ${to})
  ?p wdt:P31 wd:Q5.
  ?p wdt:P569 ?born.
  FILTER(YEAR(?born) >= ${OLDEST})
  OPTIONAL { ?p rdfs:label ?en. FILTER(LANG(?en) = "en") }
  OPTIONAL { ?p rdfs:label ?mul. FILTER(LANG(?mul) = "mul") }
  OPTIONAL { ?p wdt:P742 ?pen. }
}`;

const LETTERS = { ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ß: "ss", æ: "ae", œ: "oe", ı: "i" };
export const fold = (text) => String(text ?? "").normalize("NFKD").toLowerCase().replace(/[øłđðþßæœı]/g, (letter) => LETTERS[letter]).replace(/[^a-z0-9]/g, "");

/** The name as it goes on the list, or "" when it does not belong there. */
export function tidy(text) {
  const name = String(text ?? "").normalize("NFC").replace(/\(.*?\)/g, " ").replace(/[‘’`´]/g, "'").replace(/\s+/g, " ").trim();
  const words = name.split(" ");
  // One word can be an ordinary first name. Those are only added by hand.
  if (words.length < 2 || words.length > 4 || name.length > 40) return "";
  // Only letters that a user name can stand for, so no other scripts.
  if (!/^[\p{Script=Latin}\p{M}\d .'’-]+$/u.test(name) || !/\p{L}/u.test(name)) return "";
  // Kings and popes with a number, and titles like "Queen of".
  if (words.some((word) => /^(?=[IVXL]+$)[IVXL]+$/.test(word)) || /\b(of|the|and)\b/i.test(name)) return "";
  if (words.at(-1).replace(/[^\p{L}]/gu, "").length < 2 || fold(name).length < 6) return "";
  return name;
}

/** Pen names can be anything, so only those that look like a name: "E. D. Ward" would also be everyone called Edward. */
export const pen = (text) => (tidy(text).split(" ").every((word) => /^\p{Lu}[\p{L}\p{M}-]{2,}$/u.test(word)) ? tidy(text) : "");

const common = JSON.parse(fs.readFileSync(new URL("common.json", import.meta.url), "utf8"));
const firsts = new Set(common.first.map(fold));
const lasts = new Set(common.last.map(fold));
/** James Jones, Luis Garcia: too many people have that name. */
export const ordinary = (name) => { const words = name.split(" "); return firsts.has(fold(words[0])) && lasts.has(fold(words.slice(1).join(""))); };

/** Nobody under 18. now: for tests. */
export const adult = (born, now = new Date()) => {
  const date = new Date(born);
  if (Number.isNaN(date.getTime())) return false;
  return Date.UTC(date.getUTCFullYear() + 18, date.getUTCMonth(), date.getUTCDate()) <= now.getTime();
};

/** rows: what Wikidata answered. known: folded names that are on another list already. */
export function build(rows, known = new Set(), now = new Date()) {
  const found = new Map();
  for (const row of rows) {
    if (!adult(row.born, now)) continue;
    for (const name of [tidy(row.en || row.mul), pen(row.pen)]) {
      const key = fold(name);
      if (name && !ordinary(name) && !known.has(key) && !found.has(key)) found.set(key, name);
    }
  }
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, name]) => name);
}

export const read = (text) => text.split(/\r?\n/).map((line) => line.replace(/#.*/, "").trim()).filter(Boolean);

async function ask(from, to, tries = 4) {
  for (let i = 1; ; i += 1) {
    let status = 0;
    try {
      const res = await fetch(ENDPOINT, { method: "POST", headers: { "user-agent": AGENT, accept: "application/sparql-results+json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ query: query(from, to) }), signal: AbortSignal.timeout(90_000) });
      status = res.status;
      if (res.ok) {
        const { results } = await res.json();
        return results.bindings.map((row) => Object.fromEntries(Object.entries(row).map(([key, { value }]) => [key, value])));
      }
      // Not allowed: asking again does not help.
      if (status === 403) throw Object.assign(new Error(`Wikidata refused: ${(await res.text()).slice(0, 300)}`), { final: true });
      if (status === 429) { await sleep(Math.min(Number(res.headers.get("retry-after")) || 60, 300) * 1000); continue; }
    } catch (error) {
      if (error.final) throw error;
      status ||= error.message;
    }
    // Too much for one question: the caller makes it smaller.
    if (to - from > 1 && i >= 2) return null;
    if (i >= tries) throw new Error(`Wikidata did not answer for ${from} to ${to} (${status}).`);
    await sleep(i * 15_000);
  }
}

/** One question at a time, and smaller ones when a question is too big. */
async function collect(from, to) {
  const rows = await ask(from, to);
  await sleep(3000);
  if (rows) { console.log(`${from} to ${to - 1} pages: ${rows.length} rows`); return rows; }
  const half = Math.floor((from + to) / 2);
  return [...await collect(from, half), ...await collect(half, to)];
}

async function main() {
  const rows = [];
  const steps = [1000, 150, 100, 80, 65, 55, 48, 43, 39, 36, 34, 32, 31, 30].filter((step) => step > MIN).concat(MIN);
  for (let i = 1; i < steps.length; i += 1) rows.push(...await collect(steps[i], steps[i - 1]));
  const known = new Set(["closed", "famous", "removed"].flatMap((name) => read(fs.readFileSync(new URL(`../names/${name}.txt`, import.meta.url), "utf8"))).map(fold));
  const names = build(rows, known);
  const before = fs.existsSync(FILE) ? read(fs.readFileSync(FILE, "utf8")).length : 0;
  // A bad answer never empties the list.
  if (names.length < 2000 || names.length < before * 0.8) throw new Error(`Only ${names.length} names, and there were ${before}. Nothing was changed.`);
  fs.writeFileSync(FILE, `# Made by scripts/update.mjs on ${new Date().toISOString().slice(0, 10)}. Do not change this file by hand: it is made again every month.
# People born since ${OLDEST}, 18 or older, with a page in at least ${MIN} projects like Wikipedia, from Wikidata (CC0).
# Names that are in closed.txt or famous.txt are left out here. Ordinary people can have these names too: flag, never block.
${names.join("\n")}\n`);
  console.log(`${names.length} names, there were ${before}.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
