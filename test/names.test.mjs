import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { adult, build, buildCompanies, company, fold, ordinary, pen, read, tidy } from "../scripts/update.mjs";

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

test("the lists are clean", () => {
  for (const name of ["closed", "famous", "wikidata"]) {
    const lines = list(name);
    if (name !== "wikidata") assert.ok(lines.length > 1000, name);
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
