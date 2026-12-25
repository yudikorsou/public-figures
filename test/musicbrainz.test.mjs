import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { artists, sort } from "../scripts/musicbrainz.mjs";

const N = "\\N";
function tables(change = {}, pending = false) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "mb-"));
  // id, name, type, year of birth, releases
  const people = [[1, "Maya Vale", 1, 1980, 50], [2, "The Hollow Lanterns", 2, N, 45], [3, "Zintara", 1, 1990, 30], [4, "Young Talent", 1, 2012, 60], [5, "Teo Rayburn", 1, N, 14], [6, "New Someone", 1, N, 50], [7, "Hobby Person", 1, 1980, 3], [8, "Various Artists", 3, N, 90], [9, "James Jones", 1, 1970, 60]];
  const out = { artist: [], artist_alias: [], artist_credit_name: [], release_group: [], release: [], release_country: [], release_unknown_country: [] };
  let release = 0;
  for (const [id, name, type, year, count] of people) {
    out.artist.push([id, "gid", name, name, year, N, N, N, N, N, type, N, N, "", "now", "f", N, N]);
    out.artist_credit_name.push([100 + id, 0, id, name, ""]);
    for (let i = 0; i < count; i += 1) {
      release += 1;
      if (i < count / 3) out.release_group.push([release, "gid", "x", 100 + id, 1, "", "now"]);
      out.release.push([release, "gid", "x", 100 + id, 1, 1, N, N, N, N, "", -1, "now"]);
      out[i % 2 ? "release_country" : "release_unknown_country"].push(i % 2 ? [release, 1, id === 6 ? 2024 : 1999, N, N] : [release, id === 6 ? 2023 : 1998, N, N]);
    }
  }
  const alias = (artist, name, type) => out.artist_alias.push([1, artist, name, N, "now", type, name, N, N, N, N, N, N, "f", "f", ""].slice(0, 15).concat([]));
  alias(1, "Marianne Oldenkamp", 2); alias(1, "Maja Valle Typing", 3); alias(5, "Theodore Rayburnson", 2);
  // With the column edits_pending, as it was before.
  if (pending) for (const [name, before] of [["artist", 14], ["artist_alias", 4], ["release_group", 6], ["release", 11]]) for (const row of out[name]) row.splice(before, 0, 0);
  Object.assign(out, change);
  for (const [name, rows] of Object.entries(out)) fs.writeFileSync(path.join(folder, name), rows.map((row) => row.join("\t")).join("\n") + "\n");
  return folder;
}

test("artists of MusicBrainz", async () => {
  const now = new Date("2026-06-15T00:00:00Z");
  const all = await artists(tables());
  assert.deepEqual(await artists(tables({}, true)), all);
  assert.deepEqual(all.map((one) => one.name), ["Maya Vale", "The Hollow Lanterns", "Zintara", "Young Talent", "Teo Rayburn", "New Someone", "James Jones"]);
  assert.deepEqual([all[0].releases, all[0].works, all[0].first, all[0].also], [50, 17, 1998, ["Marianne Oldenkamp"]]);
  // Not: someone under 18, someone new without a date of birth, and an ordinary name. The legal name counts only for well-known artists.
  assert.deepEqual(sort(all, new Set(), new Set(), now), { top: ["Marianne Oldenkamp", "Maya Vale", "The Hollow Lanterns"], rest: ["Teo Rayburn", "Zintara"] });
  assert.deepEqual(sort(all, new Set(["mayavale"]), new Set(["mayavale", "zintara"]), now), { top: ["Marianne Oldenkamp", "The Hollow Lanterns"], rest: ["Teo Rayburn"] });
});

test("a changed table is noticed", async () => {
  await assert.rejects(artists(tables({ release: [[1, "gid", "x"]] })), /release of MusicBrainz has 3 columns/);
});
