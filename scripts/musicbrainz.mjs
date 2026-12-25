// Makes names/musicbrainz.txt and names/musicbrainz-all.txt from the core data of MusicBrainz (CC0).
//   node scripts/musicbrainz.mjs <folder with the tables> [look]
// The workflow musicbrainz.yml downloads the tables. Only mbdump.tar.bz2 is used: the other files, such as ratings and tags, have a licence that does not fit here.
// With "look" nothing is saved, and it only shows what would be on the lists.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { pathToFileURL } from "node:url";
import { adult, company, firsts, fold, lasts, listed, ordinary, save, tidy } from "./update.mjs";
import { also } from "./people.mjs";

// How many releases (editions count too) and how many different albums, singles and EPs. Most people who ever put music online have less.
export const KNOWN = { releases: 40, works: 10 };
export const OTHERS = { releases: 12, works: 4 };
const STAGE = { releases: 25, works: 6 };
// Nobody under 18. Without a date of birth: someone whose first release is this many years old.
const YEARS = 15;

// The tables that are used, with the number of columns. The bigger number is with the column edits_pending, which MusicBrainz is taking away. When MusicBrainz changes a table, this has to be looked at again.
const COLUMNS = { artist: [18, 19], artist_alias: [15, 16], artist_credit_name: [5], release_group: [7, 8], release: [13, 14], release_country: [5], release_unknown_country: [4] };
export const TABLES = Object.keys(COLUMNS);

const text = (value) => (value === "\\N" ? "" : value.replace(/\\(.)/g, (_, c) => ({ t: " ", n: " ", r: " " })[c] ?? c));
const number = (value) => (value === "\\N" ? 0 : Number(value));

async function* rows(folder, table) {
  let first = true;
  for await (const line of readline.createInterface({ input: fs.createReadStream(path.join(folder, table)), crlfDelay: Infinity })) {
    const row = line.split("\t");
    if (first && !COLUMNS[table].includes(row.length)) throw new Error(`The table ${table} of MusicBrainz has ${row.length} columns now, and not ${COLUMNS[table].join(" or ")}. Look at scripts/musicbrainz.mjs again.`);
    first = false;
    yield row;
  }
}
/** A list of numbers that grows. */
class Numbers {
  data = new Int32Array(1 << 20);
  get(n) { return this.data[n] ?? 0; }
  set(n, value) { if (n >= this.data.length) { const more = new Int32Array(Math.max(n + 1, this.data.length * 2)); more.set(this.data); this.data = more; } this.data[n] = value; }
  add(n, value = 1) { this.set(n, this.get(n) + value); }
}

/** Every artist with enough releases: { name, group, born, first, releases, works, also: [other names] }. */
export async function artists(folder, least = OTHERS) {
  // First everything per credit, because a release is on a credit, and a credit has one or more artists.
  const [works, releases, first, creditOf] = [new Numbers(), new Numbers(), new Numbers(), new Numbers()];
  // 1 album, 2 single, 3 EP.
  for await (const row of rows(folder, "release_group")) if (["1", "2", "3"].includes(row[4])) works.add(Number(row[3]));
  // 1 official: no bootlegs or promotion.
  for await (const row of rows(folder, "release")) if (row[5] === "1") { releases.add(Number(row[3])); creditOf.set(Number(row[0]), Number(row[3])); }
  for (const [table, column] of [["release_country", 2], ["release_unknown_country", 1]]) for await (const row of rows(folder, table)) {
    const [credit, year] = [creditOf.get(Number(row[0])), number(row[column])];
    if (credit && year > 1880 && (!first.get(credit) || year < first.get(credit))) first.set(credit, year);
  }
  const [allWorks, allReleases, allFirst] = [new Numbers(), new Numbers(), new Numbers()];
  for await (const row of rows(folder, "artist_credit_name")) {
    const [credit, artist] = [Number(row[0]), Number(row[2])];
    allWorks.add(artist, works.get(credit));
    allReleases.add(artist, releases.get(credit));
    const year = first.get(credit);
    if (year && (!allFirst.get(artist) || year < allFirst.get(artist))) allFirst.set(artist, year);
  }
  const found = new Map();
  for await (const row of rows(folder, "artist")) {
    const id = Number(row[0]);
    // 1 person, 2 group, 5 orchestra, 6 choir. Not: characters, and names like "Various Artists".
    if (!["1", "2", "5", "6"].includes(row[10]) || allReleases.get(id) < least.releases || allWorks.get(id) < least.works) continue;
    const [year, month, day] = [number(row[4]), number(row[5]), number(row[6])];
    const born = row[10] === "1" && year ? `${String(year).padStart(4, "0")}-${String(month || 1).padStart(2, "0")}-${String(day || 1).padStart(2, "0")}T00:00:00Z` : "";
    found.set(id, { name: text(row[2]), group: row[10] !== "1", born, first: allFirst.get(id), releases: allReleases.get(id), works: allWorks.get(id), also: [] });
  }
  // 1 another artist name, 2 the legal name. Not: 3, which are only mistakes that people make in the search box.
  for await (const row of rows(folder, "artist_alias")) if (["1", "2"].includes(row[row.length - 10])) found.get(Number(row[1]))?.also.push(text(row[2]));
  return [...found.values()];
}

/** top: flag by name. rest: only with a word like "official". known and listedAll: what is on other lists already. */
export function sort(all, known = new Set(), listedAll = new Set(), now = new Date()) {
  const grown = (one) => one.group || (one.born ? adult(one.born, now) : one.first > 0 && one.first <= now.getUTCFullYear() - YEARS);
  const enough = (one, least) => one.releases >= least.releases && one.works >= least.works;
  const words = new Map();
  const good = all.filter(grown);
  for (const one of good) if (!one.group) { const name = tidy(one.name); if (name) for (const word of [name.split(" ")[0], name.split(" ").at(-1)]) words.set(fold(word), (words.get(fold(word)) ?? 0) + 1); }
  const [top, rest] = [new Map(), new Map()];
  const put = (list, name) => { const key = fold(name); if (name && !known.has(key) && !ordinary(name) && !list.has(key)) list.set(key, name); };
  for (const one of good) {
    const name = one.group ? company(one.name) : tidy(one.name);
    const key = fold(name || one.name);
    if (name && name.includes(" ")) put(enough(one, KNOWN) && key.length >= 8 ? top : rest, name);
    else if (enough(one, STAGE) && /^[\p{Script=Latin}\p{M}\d.'’$-]{3,30}$/u.test(one.name) && key.length >= 4 && !firsts.has(key) && !lasts.has(key) && (words.get(key) ?? 0) < 3) put(rest, one.name);
    if (!one.group && enough(one, KNOWN)) for (const other of one.also) put(top, also(other));
  }
  const names = (list, not) => [...list].filter(([key]) => !not(key)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, name]) => name);
  return { top: names(top, () => false), rest: names(rest, (key) => top.has(key) || listedAll.has(key)) };
}

async function main(folder, action) {
  const names = fs.readdirSync(new URL("../names/", import.meta.url)).map((file) => file.replace(/\.txt$/, "")).filter((name) => !name.startsWith("musicbrainz") && !["companies", "wikidata-companies", "official-words"].includes(name));
  const byName = names.filter((name) => !name.endsWith("-all") && name !== "stage-names");
  const all = await artists(folder);
  const { top, rest } = sort(all, listed(byName), listed(names));
  console.log(`${all.length} artists with enough releases. ${top.length} by name, ${rest.length} others.`);
  if (action === "look") {
    const some = (list, n) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / n)) === 0).slice(0, n);
    const show = (title, list) => console.log(`\n${title} (${list.length}): ${some(list, 60).join(", ")}`);
    show("By name", top);
    show("Others", rest);
    show("Others of one word", rest.filter((name) => !name.includes(" ")));
    for (const [releases, works] of [[12, 4], [20, 6], [30, 8], [40, 10], [60, 12], [100, 15]]) show(`About ${releases} releases and ${works} works`, all.filter((one) => one.releases >= releases && one.releases < releases * 1.2 && one.works >= works).map((one) => one.name));
    return;
  }
  const from = "from the core data of MusicBrainz (CC0), and not on another list";
  save(new URL("../names/musicbrainz.txt", import.meta.url), top, 1000, `# Music artists and groups with at least ${KNOWN.releases} releases, and other names of these artists, ${from}. People are 18 or older.\n# Ordinary people can have these names too: flag, never block.`);
  save(new URL("../names/musicbrainz-all.txt", import.meta.url), rest, 1000, `# Music artists and groups with at least ${OTHERS.releases} releases, and stage names of one word, ${from}. People are 18 or older.\n# A name alone says nothing. Only suspicious together with a word like "official" or "real", and then: flag, never block.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2], process.argv[3]);
