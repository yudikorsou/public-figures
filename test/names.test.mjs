import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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

test("the lists are clean", () => {
  for (const name of ["closed", "famous", "wikidata", "footballers", "footballers-all"]) {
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
