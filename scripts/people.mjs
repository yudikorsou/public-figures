// Makes the lists per profession, from Wikidata (CC0): music, actors, comedians, creators, athletes and bands, and stage names of one word.
// Football players have their own script (npm run update:players).
import { pathToFileURL } from "node:url";
import { OLDEST, adult, ask, collect, company, firsts, fold, lasts, listed, month, ordinary, pen, save, tidy } from "./update.mjs";

// Well known: a page in at least KNOWN projects like Wikipedia. Others need at least OTHERS.
const KNOWN = 10;
const OTHERS = 3;
const STAGE = 12;
// The professions in Wikidata, with the name they must have there, so a wrong number is noticed. Everything below them counts too: rapper is below musician.
export const GROUPS = {
  music: { about: "Singers, rappers, musicians, composers, producers and DJs", roots: { Q639669: /^musician$/, Q177220: /^singer$/, Q753110: /^songwriter$/, Q36834: /^composer$/, Q183945: /producer$/, Q130857: /^(disc jockey|dj)$/, Q158852: /^conductor$/ }, least: [5000, 5000] },
  comedians: { about: "Comedians and cabaret artists", roots: { Q245068: /^comedian$/, Q15214752: /^cabaret/ }, least: [500, 500] },
  actors: { about: "Actors in films, series and theatre", roots: { Q33999: /^actor$/ }, least: [5000, 5000] },
  creators: { about: "YouTubers, streamers and influencers", roots: { Q17125263: /^youtuber$/, Q2906862: /influencer$/ }, least: [200, 200] },
  athletes: { about: "Athletes in all sports except football (soccer), which has its own lists", roots: { Q2066131: /^athlete$/ }, without: "Q937857", least: [5000, 10000] },
};
const BAND = "Q215380";

const idOf = (url) => /Q\d+$/.exec(url)?.[0] ?? "";
export const labelQuery = (ids) => () => `SELECT ?p ?en WHERE { VALUES ?p { ${ids.map((id) => `wd:${id}`).join(" ")} } ?p rdfs:label ?en. FILTER(LANG(?en) = "en") }`;
export const belowQuery = (id) => () => `SELECT DISTINCT ?p WHERE { ?p wdt:P279* wd:${id}. }`;
export const peopleQuery = (jobs) => (from, to) => `SELECT ?p ?born ?pages ?job ?en ?mul ?pen WHERE {
  hint:Query hint:optimizer "None".
  ?p wdt:P569 ?born. hint:Prior hint:rangeSafe true.
  FILTER(?born >= "${month(from)}T00:00:00Z"^^xsd:dateTime && ?born < "${month(to)}T00:00:00Z"^^xsd:dateTime)
  ?p wikibase:sitelinks ?pages.
  FILTER(?pages >= ${OTHERS})
  ?p wdt:P106 ?job.
  FILTER(?job IN (${jobs.map((id) => `wd:${id}`).join(", ")}))
  OPTIONAL { ?p rdfs:label ?en. FILTER(LANG(?en) = "en") }
  OPTIONAL { ?p rdfs:label ?mul. FILTER(LANG(?mul) = "mul") }
  OPTIONAL { ?p wdt:P742 ?pen. }
}`;
export const bandQuery = (kind) => (from, to) => `SELECT ?p ?pages ?en ?mul WHERE {
  hint:Query hint:optimizer "None".
  ?p wdt:P31 wd:${kind}.
  ?p wikibase:sitelinks ?pages.
  FILTER(?pages >= ${from} && ?pages < ${to})
  OPTIONAL { ?p rdfs:label ?en. FILTER(LANG(?en) = "en") }
  OPTIONAL { ?p rdfs:label ?mul. FILTER(LANG(?mul) = "mul") }
}`;

/** Collects names a part at a time, because all answers together are too big to keep. jobs: { Q33999: ["actors"] }. */
export function sorter(jobs, removed = new Set(), now = new Date()) {
  const lists = Object.fromEntries(Object.keys(GROUPS).map((group) => [group, new Map()]));
  const single = new Map();
  // How often a word is someone's first or last name. Then it is not only a stage name.
  const words = new Map();
  const put = (list, name, pages) => { const key = fold(name); if (name && !removed.has(key) && !ordinary(name) && (list.get(key)?.pages ?? -1) < pages) list.set(key, { name, pages }); };
  return {
    add(rows) {
      const counted = new Set();
      for (const row of rows) {
        if (!adult(row.born, now)) continue;
        const pages = Number(row.pages);
        const label = String(row.en || row.mul || "");
        const name = tidy(label);
        for (const group of jobs[idOf(row.job)] ?? []) for (const one of [name, pen(row.pen)]) put(lists[group], one, pages);
        if (counted.has(row.p)) continue;
        counted.add(row.p);
        if (name) for (const word of [name.split(" ")[0], name.split(" ").at(-1)]) words.set(fold(word), (words.get(fold(word)) ?? 0) + 1);
        else if (pages >= STAGE && /^[\p{Script=Latin}\p{M}\d.'’$-]{3,30}$/u.test(label) && fold(label).length >= 4 && !removed.has(fold(label))) single.set(fold(label), label);
      }
    },
    lists(group) {
      const all = [...lists[group]].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, one]) => one);
      return [all.filter((one) => one.pages >= KNOWN).map((one) => one.name), all.filter((one) => one.pages < KNOWN).map((one) => one.name)];
    },
    stage: () => [...single].filter(([key]) => !firsts.has(key) && !lasts.has(key) && (words.get(key) ?? 0) < 3).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, name]) => name),
  };
}

/** Bands: names of two words or more that are well known, and all others. One word, like Queen or Kiss, is nearly always also an ordinary word. */
export function sortBands(rows, removed = new Set()) {
  const found = new Map();
  for (const row of rows) { const name = company(row.en || row.mul); const key = fold(name); if (name && !removed.has(key) && (found.get(key)?.pages ?? -1) < Number(row.pages)) found.set(key, { name, pages: Number(row.pages) }); }
  const all = [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, one]) => ({ ...one, top: one.pages >= KNOWN && one.name.includes(" ") && key.length >= 8 }));
  return [all.filter((one) => one.top).map((one) => one.name), all.filter((one) => !one.top).map((one) => one.name)];
}

const file = (name) => new URL(`../names/${name}.txt`, import.meta.url);
const FLAG = "Ordinary people can have these names too: flag, never block.";
const WITH_WORD = 'A name alone says nothing. Only suspicious together with a word like "official" or "real", and then: flag, never block.';

async function main() {
  const below = async (id) => (await ask(belowQuery(id), 0, 1)).map((row) => idOf(row.p)).filter(Boolean);
  const roots = Object.values(GROUPS).flatMap((group) => Object.keys(group.roots));
  const labels = Object.fromEntries((await ask(labelQuery(roots), 0, 1)).map((row) => [idOf(row.p), row.en]));
  const jobs = {};
  for (const [group, { roots: wanted, without }] of Object.entries(GROUPS)) {
    const not = new Set(without ? await below(without) : []);
    for (const [id, right] of Object.entries(wanted)) {
      if (!right.test(String(labels[id] ?? "").toLowerCase())) throw new Error(`${id} is "${labels[id]}" in Wikidata, and that is not right for ${group}.`);
      for (const job of await below(id)) if (!not.has(job)) (jobs[job] ??= new Set()).add(group);
      await new Promise((done) => setTimeout(done, 1000));
    }
    console.log(`${group}: ${Object.values(jobs).filter((set) => set.has(group)).length} professions`);
  }
  if (process.argv[2] === "probe") return;

  const removed = listed(["closed", "famous", "removed"]);
  const names = sorter(jobs, removed);
  const make = peopleQuery(Object.keys(jobs));
  const end = (new Date().getUTCFullYear() - 18 - OLDEST) * 12 + new Date().getUTCMonth() + 1;
  for (let from = 0; from < end;) {
    const to = Math.min(from + (from < 480 ? 60 : from < 720 ? 12 : 6), end);
    names.add(await collect(make, from, to, "months"));
    from = to;
  }
  const bands = [];
  for (const kind of await below(BAND)) for (const row of await collect(bandQuery(kind), OTHERS, 1000)) bands.push(row);

  // First everything is made, and only then something is saved.
  const [top, others] = sortBands(bands, removed);
  const groups = Object.entries(GROUPS).map(([group, { about, least }]) => ({ group, about, least, found: names.lists(group) }));
  groups.push({ group: "bands", about: "Bands and other music groups", least: [1000, 1000], found: [top, others] });
  const since = `18 or older, born since ${OLDEST}, `;
  for (const { group, about, least, found } of groups) {
    const who = group === "bands" ? "" : since;
    save(file(group), found[0], least[0], `# ${about}, ${who}with a page in at least ${KNOWN} projects like Wikipedia, from Wikidata (CC0).\n# ${FLAG}`);
    save(file(`${group}-all`), found[1], least[1], `# ${about}, ${who}with a page in at least ${OTHERS} projects like Wikipedia, from Wikidata (CC0). The well-known ones are in ${group}.txt.\n# ${WITH_WORD}`);
  }
  save(file("stage-names"), names.stage(), 200, `# Names of one word of the people in the lists per profession, ${since}with a page in at least ${STAGE} projects like Wikipedia, from Wikidata (CC0).\n# Many are ordinary words too. ${WITH_WORD}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
