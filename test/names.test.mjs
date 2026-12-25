import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GROUPS, also, alsoQuery, belowQuery, peopleQuery, sortBands, sorter } from "../scripts/people.mjs";
import { adult, build, buildCompanies, buildPlayers, company, fold, ordinary, pen, playerQuery, read, tidy } from "../scripts/update.mjs";

const list = (name) => { const file = new URL(`../names/${name}.txt`, import.meta.url); return fs.existsSync(file) ? read(fs.readFileSync(file, "utf8")) : []; };

test("only names that belong on the list", () => {
  assert.equal(tidy("Beyoncé  Knowles"), "Beyoncé Knowles");
  assert.equal(tidy("Pelé (footballer) Silva"), "Pelé Silva");
  for (const no of ["Anna", "Elizabeth II", "Margaret of Denmark", "Лев Толстой", "A very long name with too many words", "", null, "X Y", "Bad <b>name</b>"]) assert.equal(tidy(no), "", String(no));
});

test("pen names and very common names", () => {
  assert.deepEqual(["Star Maya", "E. D. Ward", "R. Obert", "Cain't Recall", "the Voice", "Anna"].map(pen), ["Star Maya", "", "", "", "", ""]);
  assert.deepEqual(["James Jones", "Luis García", "Jan de Vries", "James Corden", "Xavi Simons"].map(ordinary), [true, true, true, false, false]);
});

test("companies", () => {
  assert.deepEqual(["Binance", "AT&T", "Yahoo!", "Honda (company)", "Газпром", "BP", "Anna", "Smith", "7777"].map(company), ["Binance", "", "Yahoo", "Honda", "", "", "", "", ""]);
  assert.deepEqual(buildCompanies([{ en: "Acme Corp" }, { mul: "acme corp" }, { en: "Known" }], new Set(["known"])), ["Acme Corp"]);
  const lines = list("companies");
  assert.ok(lines.length > 500);
  const keys = lines.map((line) => fold(line));
  assert.equal(new Set(keys).size, keys.length);
  for (const line of lines) assert.ok(/^[!?]?[\p{L}\p{M}\d .'&-]+$/u.test(line) && fold(line).length >= 3, line);
  for (const word of list("official-words")) assert.match(word, /^[a-z]{2,20}$/);
});

test("nobody under 18, and no doubles", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  assert.deepEqual([adult("2008-06-15T00:00:00Z", now), adult("2008-06-16T00:00:00Z", now), adult("", now)], [true, false, false]);
  const rows = [{ born: "1980-01-01T00:00:00Z", en: "Maya Vale", pen: "Star Maya" }, { born: "1980-01-01T00:00:00Z", mul: "Máya Vale" }, { born: "2015-01-01T00:00:00Z", en: "Little Kid" }, { born: "1970-01-01T00:00:00Z", en: "Known Person" }];
  assert.deepEqual(build(rows, new Set(["knownperson"]), now), ["Maya Vale", "Star Maya"]);
});

test("football players", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  const born = "1995-03-02T00:00:00Z";
  const rows = [{ born, pages: "14", en: "Maya Vale" }, { born, pages: "2", en: "Teo Rayburn" }, { born, pages: "1", mul: "Mayá Vale" }, { born, pages: "30", en: "Ronaldinho" }, { born, pages: "40", en: "Known Person" }, { born, pages: "2", en: "James Jones" }, { born: "2009-03-02T00:00:00Z", pages: "20", en: "Young Talent" }];
  assert.deepEqual(buildPlayers(rows, new Set(["knownperson"]), 10, now), { top: ["Maya Vale"], rest: ["Teo Rayburn"] });
  // Only the year is known: 18 for certain at the end of 2026.
  assert.deepEqual([adult("2008-01-01T00:00:00Z", now), adult("2007-01-01T00:00:00Z", now)], [false, true]);
  assert.match(playerQuery(0, 14), /"1900-01-01T[^]*"1901-03-01T/);
});

test("names per profession", () => {
  const now = new Date("2026-06-15T00:00:00Z");
  const row = (n, en, pages, job = "Q1", more = {}) => ({ p: `x/Q${n}`, born: "1980-03-02T00:00:00Z", pages: String(pages), job: `http://www.wikidata.org/entity/${job}`, en, ...more });
  const names = sorter({ Q1: new Set(["actors"]), Q2: new Set(["music", "comedians"]) }, new Set(["goneperson"]), now);
  names.add([row(1, "Maya Vale", 12), row(1, "Maya Vale", 12, "Q2"), row(2, "Teo Rayburn", 4), row(3, "Zintara", 20, "Q2"), row(4, "Gone Person", 30), row(5, "James Jones", 30), row(6, "Young Talent", 30, "Q1", { born: "2010-03-02T00:00:00Z" }), row(7, "Unknown Job", 30, "Q9"), row(8, "Corin", 30), row(9, "Smallname", 3)]);
  names.add([10, 11, 12].map((n) => row(n, `Corin Dalemont${"abc"[n - 10]}`, 3)));
  assert.deepEqual(names.lists("actors"), [["Maya Vale"], ["Corin Dalemonta", "Corin Dalemontb", "Corin Dalemontc", "Teo Rayburn"]]);
  assert.deepEqual([names.lists("music"), names.lists("comedians")[0]], [[["Maya Vale"], []], ["Maya Vale"]]);
  assert.deepEqual(names.stage(), ["Zintara"], "Corin is also a first name");
  assert.deepEqual(sortBands([{ en: "The Hollow Lanterns", pages: "14" }, { en: "Queen", pages: "90" }, { en: "Small Band Here", pages: "3" }]), [["The Hollow Lanterns"], ["Queen", "Small Band Here"]]);
  // Writers need more pages than politicians.
  const more = sorter({ Q3: new Set(["writers", "politicians"]) }, new Set(), now);
  more.add([row(1, "Maya Vale", 4, "Q3")]);
  assert.deepEqual([more.lists("writers")[1], more.lists("politicians")[1]], [[], ["Maya Vale"]]);
  assert.deepEqual(["Marshall Mathers", "Maya van der Vale", "Marshall Bruce Mathers III", "J. K. Vale", "The King", "King Vale", "maya vale", "Slim", "Alex Ander"].map(also), ["Marshall Mathers", "Maya van der Vale", "", "", "", "", "", "", ""]);
  assert.match(alsoQuery(0, 12), /altLabel/);
  assert.match(belowQuery("Q1", true)(), /P279\? wd:Q1/);
  assert.ok(Object.values(GROUPS).every((group) => ["stars", "leaders"].includes(group.part) && group.least.length === 2));
  assert.match(peopleQuery(["Q1", "Q2"])(0, 12), /IN \(wd:Q1, wd:Q2\)/);
});

test("the lists are clean", () => {
  const files = fs.readdirSync(new URL("../names/", import.meta.url)).map((file) => file.replace(/\.txt$/, "")).filter((name) => !["companies", "wikidata-companies", "official-words", "removed"].includes(name));
  for (const name of files) {
    const lines = list(name);
    if (["closed", "famous"].includes(name)) assert.ok(lines.length > 1000, name);
    for (const line of lines) {
      assert.ok(line.length <= 60 && fold(line).length >= 3, `${name}: ${line}`);
      assert.ok(!/[<>"\\]|https?:/.test(line), `${name}: ${line}`);
    }
  }
  const closed = list("closed").map(fold);
  // Ordinary first names never belong in the closed list.
  for (const first of ["anna", "tom", "maria", "mohammed", "john", "sem", "daan", "ali", "david", "emma"]) assert.ok(!closed.includes(first), first);
  assert.equal(new Set(closed).size, closed.length, `double: ${closed.filter((item, i) => closed.indexOf(item) !== i)}`);
});
