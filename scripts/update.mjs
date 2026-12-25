// Makes names/wikidata.txt: people with a page in many language editions of Wikipedia, from Wikidata (CC0).
// And names/wikidata-companies.txt, the same for companies. With the word "players": names/footballers.txt and names/footballers-all.txt. The lists made by hand are never changed by a script.
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const FILE = new URL("../names/wikidata.txt", import.meta.url);
const COMPANIES = new URL("../names/wikidata-companies.txt", import.meta.url);
const PLAYERS = new URL("../names/footballers.txt", import.meta.url);
const ALL_PLAYERS = new URL("../names/footballers-all.txt", import.meta.url);
const MIN = Number(process.env.MIN_PAGES || 30);
const MIN_COMPANY = Number(process.env.MIN_COMPANY_PAGES || 20);
const MIN_PLAYER = Number(process.env.MIN_PLAYER_PAGES || 10);
export const OLDEST = 1900;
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

// Companies, banks, airlines, shops, broadcasters, websites, social networks, football clubs, parties, charities, agencies and the like.
const KINDS = "Q4830453 Q6881511 Q783794 Q891723 Q22687 Q46970 Q18388277 Q507619 Q210167 Q1194970 Q15265344 Q1616075 Q484652 Q327333 Q35127 Q3220391 Q476028 Q163740 Q157031 Q431289 Q786820 Q11032 Q1110794 Q192350 Q178790 Q1331793 Q1137109 Q2085381 Q740752 Q1589009 Q219577 Q17127659 Q1668024 Q13479982".split(" ");
export const companyQuery = (from, to) => `SELECT DISTINCT ?p ?en ?mul WHERE {
  hint:Query hint:optimizer "None".
  ?p wikibase:sitelinks ?n. hint:Prior hint:rangeSafe true.
  FILTER(?n >= ${from} && ?n < ${to})
  ?p wdt:P31 ?kind.
  FILTER(?kind IN (${KINDS.map((id) => `wd:${id}`).join(", ")}))
  OPTIONAL { ?p rdfs:label ?en. FILTER(LANG(?en) = "en") }
  OPTIONAL { ?p rdfs:label ?mul. FILTER(LANG(?mul) = "mul") }
}`;

/** Football players (Q937857) by the month they were born, counted from January 1900. pages: how many projects like Wikipedia have a page. */
export const month = (n) => new Date(Date.UTC(OLDEST, n, 1)).toISOString().slice(0, 10);
export const playerQuery = (from, to) => `SELECT ?p ?born ?pages ?en ?mul WHERE {
  hint:Query hint:optimizer "None".
  ?p wdt:P569 ?born. hint:Prior hint:rangeSafe true.
  FILTER(?born >= "${month(from)}T00:00:00Z"^^xsd:dateTime && ?born < "${month(to)}T00:00:00Z"^^xsd:dateTime)
  ?p wdt:P106 wd:Q937857.
  ?p wikibase:sitelinks ?pages.
  OPTIONAL { ?p rdfs:label ?en. FILTER(LANG(?en) = "en") }
  OPTIONAL { ?p rdfs:label ?mul. FILTER(LANG(?mul) = "mul") }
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
export const firsts = new Set(common.first.map(fold));
export const lasts = new Set(common.last.map(fold));
/** James Jones, Luis Garcia: too many people have that name. */
export const ordinary = (name) => { const words = name.split(" "); return firsts.has(fold(words[0])) && lasts.has(fold(words.slice(1).join(""))); };

/** One to four words, and never only a very common first or last name. */
export function company(text) {
  const name = String(text ?? "").normalize("NFC").replace(/\(.*?\)/g, " ").replace(/[‘’`´]/g, "'").replace(/[!?*]/g, "").replace(/\s+/g, " ").trim();
  const key = fold(name);
  if (!name || name.split(" ").length > 4 || name.length > 40 || key.length < 4 || !/[a-z]/.test(key)) return "";
  if (!/^[\p{Script=Latin}\p{M}\d .'&-]+$/u.test(name) || firsts.has(key) || lasts.has(key)) return "";
  return name;
}
export function buildCompanies(rows, known = new Set()) {
  const found = new Map();
  for (const row of rows) { const name = company(row.en || row.mul); const key = fold(name); if (name && !known.has(key) && !found.has(key)) found.set(key, name); }
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, name]) => name);
}

/** Nobody under 18. now: for tests. */
export const adult = (born, now = new Date()) => {
  // When only the year is known Wikidata says January 1, so then wait until the end of that year.
  const date = new Date(String(born).replace(/-01-01T.*$/, "-12-31T00:00:00Z"));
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

/** Two lists: players with a page in at least `pages` projects, and everyone else. */
export function buildPlayers(rows, known = new Set(), pages = MIN_PLAYER, now = new Date()) {
  const top = build(rows.filter((row) => Number(row.pages) >= pages), known, now);
  return { top, rest: build(rows.filter((row) => Number(row.pages) < pages), new Set([...known, ...top.map(fold)]), now) };
}

export const read = (text) => text.split(/\r?\n/).map((line) => line.replace(/#.*/, "").trim()).filter(Boolean);

export async function ask(make, from, to, tries = 4) {
  for (let i = 1; ; i += 1) {
    let status = 0;
    try {
      const res = await fetch(ENDPOINT, { method: "POST", headers: { "user-agent": AGENT, accept: "application/sparql-results+json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ query: make(from, to) }), signal: AbortSignal.timeout(90_000) });
      status = res.status;
      if (res.ok) {
        const { results } = await res.json();
        return results.bindings.map((row) => Object.fromEntries(Object.entries(row).map(([key, { value }]) => [key, value])));
      }
      // Not allowed: asking again does not help.
      if (status === 403 || status === 413) throw Object.assign(new Error(`Wikidata refused: ${(await res.text()).slice(0, 300)}`), { final: true });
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
export async function collect(make, from, to, what = "pages") {
  const rows = await ask(make, from, to);
  await sleep(3000);
  if (rows) { console.log(`${from} to ${to - 1} ${what}: ${rows.length} rows`); return rows; }
  const half = Math.floor((from + to) / 2);
  return [...await collect(make, from, half, what), ...await collect(make, half, to, what)];
}

export const listed = (names) => new Set(names.flatMap((name) => read(fs.readFileSync(new URL(`../names/${name}.txt`, import.meta.url), "utf8"))).map(fold));
/** A bad answer never empties a list. */
export function save(file, names, least, about) {
  const before = fs.existsSync(file) ? read(fs.readFileSync(file, "utf8")).length : 0;
  if (names.length < least || names.length < before * 0.8) throw new Error(`Only ${names.length} names, and there were ${before}. Nothing was changed.`);
  fs.writeFileSync(file, `# Made by scripts/update.mjs on ${new Date().toISOString().slice(0, 10)}. Do not change this file by hand: it is made again every month.\n${about}\n${names.join("\n")}\n`);
  console.log(`${names.length} names, there were ${before}.`);
}

async function main() {
  const rows = [];
  const steps = [1000, 150, 100, 80, 65, 55, 48, 43, 39, 36, 34, 32, 31, 30].filter((step) => step > MIN).concat(MIN);
  for (let i = 1; i < steps.length; i += 1) rows.push(...await collect(query, steps[i], steps[i - 1]));
  save(FILE, build(rows, listed(["closed", "famous", "removed"])), 2000, `# People born since ${OLDEST}, 18 or older, with a page in at least ${MIN} projects like Wikipedia, from Wikidata (CC0).
# Names that are in closed.txt or famous.txt are left out here. Ordinary people can have these names too: flag, never block.`);

  const found = [];
  const parts = [1000, 100, 60, 45, 36, 30, 26, 23, 20].filter((step) => step > MIN_COMPANY).concat(MIN_COMPANY);
  for (let i = 1; i < parts.length; i += 1) found.push(...await collect(companyQuery, parts[i], parts[i - 1]));
  save(COMPANIES, buildCompanies(found, listed(["companies", "removed"])), 1000, `# Companies and organisations with a page in at least ${MIN_COMPANY} projects like Wikipedia, from Wikidata (CC0).
# Many of these are ordinary words too. Only suspicious together with a word from official-words.txt, and then: flag, never block.`);
}
async function players() {
  const rows = [];
  // Nobody younger than 18 is asked for.
  const end = (new Date().getUTCFullYear() - 18 - OLDEST) * 12 + new Date().getUTCMonth() + 1;
  for (let from = 0; from < end;) {
    const to = Math.min(from + (from < 480 ? 120 : from < 720 ? 24 : 6), end);
    for (const row of await collect(playerQuery, from, to, "months")) rows.push(row);
    from = to;
  }
  const { top, rest } = buildPlayers(rows, listed(["closed", "famous", "removed"]));
  save(PLAYERS, top, 5000, `# Football players of 18 or older, born since ${OLDEST}, with a page in at least ${MIN_PLAYER} projects like Wikipedia, from Wikidata (CC0).
# Ordinary people can have these names too: flag, never block.`);
  save(ALL_PLAYERS, rest, 20000, `# All other football players of 18 or older in Wikidata (CC0), born since ${OLDEST}, also from small clubs.
# So many ordinary people have these names that a name alone says nothing. Only suspicious together with a word like "official" or "real", and then: flag, never block.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await (process.argv[2] === "players" ? players() : main());
