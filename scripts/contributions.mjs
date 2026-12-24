// Checks what people (and their AI) propose in professions/, and makes names/community.txt from it.
//   node scripts/contributions.mjs check          checks all files
//   node scripts/contributions.mjs build          makes names/community.txt
//   node scripts/contributions.mjs live           asks Wikidata about a few names, to see if that still works
//   node scripts/contributions.mjs pr <base> <pr> compares two copies of this repository, for a pull request
// What is checked is only read as text. Nothing from a proposal is ever run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { adult, fold, read } from "./update.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const MAX_NEW = 100;
// Sections where a group, duo or channel can be on the list too.
const GROUPS = new Set(["singers-and-bands", "musicians", "producers-and-djs", "comedians", "youtubers", "streamers"]);
// Databases that may not be copied, and links that hide where they go.
const REFUSED = /(^|\.)(transfermarkt\.[a-z.]+|imdb\.com|bit\.ly|t\.co|tinyurl\.com|goo\.gl|linktr\.ee)$/;
const LANGUAGES = /^([a-z][a-z-]{1,14})\.(?:m\.)?wikipedia\.org$/;
const AGENT = "public-figures/1.0 (https://github.com/yudikorsou/public-figures; check of proposed names)";
// Characters that nobody can see. They can hide instructions for an AI.
const HIDDEN = /[\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\u{e0000}-\u{e007f}]/u;

const common = JSON.parse(fs.readFileSync(new URL("common.json", import.meta.url), "utf8"));
const ordinary = new Set([...common.first, ...common.last].map(fold));

/** "Name | https://link" as { name, link }, or { problem }. */
export function readLine(line) {
  const parts = line.split("|").map((part) => part.trim());
  if (parts.length !== 2) return { problem: "write it as: Name | https://link" };
  const [name, link] = parts;
  if (name.length > 40 || name.split(/\s+/).length > 5 || fold(name).length < 3 || !/^[\p{Script=Latin}\p{M}\d .'’&!$-]+$/u.test(name) || name.startsWith("!")) return { problem: "the name has to be 3 to 40 Latin letters or numbers, in at most 5 words" };
  if (!/\s/.test(name) && ordinary.has(fold(name))) return { problem: "this is an ordinary first or last name, and those are for everyone" };
  let url;
  try { url = new URL(link); } catch { return { problem: "the link does not work" }; }
  if (url.protocol !== "https:" || url.username || url.port || !url.hostname.includes(".") || link.length > 300) return { problem: "the link has to start with https://" };
  if (REFUSED.test(url.hostname)) return { problem: `${url.hostname} cannot be used as a source here` };
  return { name, link: url.href };
}

/** A prompt is read by the AI of other people, so it has to be plain and open. Returns what is wrong, or "". */
export function promptProblem(text) {
  if (text.length > 8000) return "it is longer than 8000 characters";
  if (HIDDEN.test(text)) return "it has characters that nobody can see";
  if (/<!--|<[a-z/][^>]*>/i.test(text)) return "it has HTML in it";
  if (/\b(curl|wget|sudo|chmod|eval|powershell|bash -c|rm -rf|npx|pip install|npm install)\b|data:|javascript:|[A-Za-z0-9+/]{120,}/i.test(text)) return "it has commands or code in it";
  if (/\b(password|passwords|api key|secret key|seed phrase|private key|access token)\b/i.test(text)) return "it talks about passwords or keys";
  if (!/^# .+/m.test(text) || !/^## Prompt$/m.test(text)) return 'it needs a title and a part "## Prompt"';
  return "";
}

const lines = (file) => (fs.existsSync(file) ? read(fs.readFileSync(file, "utf8")) : []);
const sections = (root) => fs.readdirSync(path.join(root, "professions"), { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort();
const namesOf = (root, section) => lines(path.join(root, "professions", section, "names.txt"));

/** Everything in the folder, without looking anything up. */
export function check(root = ROOT) {
  const problems = [];
  for (const section of sections(root)) {
    const seen = new Set();
    for (const line of namesOf(root, section)) {
      const item = readLine(line);
      if (item.problem) problems.push(`professions/${section}/names.txt: ${JSON.stringify(line.slice(0, 80))}: ${item.problem}`);
      else if (seen.has(fold(item.name))) problems.push(`professions/${section}/names.txt: ${item.name} is there twice`);
      else seen.add(fold(item.name));
    }
    const prompts = path.join(root, "professions", section, "prompts");
    for (const file of fs.existsSync(prompts) ? fs.readdirSync(prompts) : []) {
      const problem = !/^[a-z0-9-]{2,60}\.md$/.test(file) ? "the file name can only have small letters, numbers and -, and ends with .md" : promptProblem(fs.readFileSync(path.join(prompts, file), "utf8"));
      if (problem) problems.push(`professions/${section}/prompts/${file.slice(0, 80)}: ${problem}`);
    }
  }
  return problems;
}

/** All names from all sections that are not closed, famous or removed already. */
export function community(root = ROOT) {
  const known = new Set(["closed", "famous", "removed"].flatMap((name) => lines(path.join(root, "names", `${name}.txt`))).map(fold));
  const found = new Map();
  for (const section of sections(root)) for (const line of namesOf(root, section)) { const { name, problem } = readLine(line); if (!problem && !known.has(fold(name)) && !found.has(fold(name))) found.set(fold(name), name); }
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, name]) => name);
}

/** Asks Wikidata about a page of Wikipedia or Wikidata. Returns { problem }, { look } for a person to check, or { ok }. */
export async function lookUp({ name, link }, section, get = ask, now = new Date()) {
  const url = new URL(link);
  const language = LANGUAGES.exec(url.hostname)?.[1];
  const id = /^(?:www\.|m\.)?wikidata\.org$/.test(url.hostname) ? /\/(Q\d+)$/.exec(url.pathname)?.[1] : "";
  let title = "";
  try { title = language ? decodeURIComponent(/^\/wiki\/([^/]+)$/.exec(url.pathname)?.[1] ?? "").replace(/_/g, " ") : ""; } catch { /* not a page */ }
  if (!id && !title) return language ? { problem: "the link is not a page about someone" } : { look: "open the link and see if it is really about this public person" };
  const answer = await get({ props: "labels|aliases|claims", ...(id ? { ids: id } : { sites: `${language.replace(/-/g, "_")}wiki`, titles: title }) });
  const item = Object.values(answer?.entities ?? {}).find((one) => one.claims);
  if (!item) return { problem: "that page does not exist, or Wikidata does not know it" };
  const called = [title.replace(/\(.*?\)/g, ""), ...Object.values(item.labels ?? {}).map((one) => one.value), ...Object.values(item.aliases ?? {}).flat().map((one) => one.value)].map(fold);
  if (!called.includes(fold(name))) return { problem: "that page is about someone with another name" };
  const values = (property) => (item.claims[property] ?? []).map((claim) => claim.mainsnak?.datavalue?.value);
  if (!values("P31").some((value) => value?.id === "Q5")) return GROUPS.has(section) ? { look: "this is a group or channel, see if it fits here" } : { problem: "that page is not about a person" };
  const born = values("P569").map((value) => value?.time).filter(Boolean).map((time) => time.replace(/^\+/, "").replace(/-00/g, "-01"));
  if (!born.length) return { look: "no date of birth is known, so make sure that this person is 18 or older" };
  return born.every((date) => date.startsWith("-") || adult(date, now)) ? { ok: true } : { problem: "nobody under 18 is put on the list" };
}
async function ask(params) {
  const res = await fetch(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", format: "json", maxlag: "5", ...params })}`, { headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
  const answer = await res.json();
  if (answer.error?.code === "maxlag") throw new Error("Wikidata is busy");
  return answer;
}

/** Every file, with its content. A link to another place counts as its own kind of content. */
function tree(root, at = "") {
  return fs.readdirSync(path.join(root, at), { withFileTypes: true }).flatMap((item) => {
    const file = path.posix.join(at, item.name);
    if (file === ".git" || item.name === "node_modules") return [];
    if (item.isDirectory()) return tree(root, file);
    return [[file, item.isFile() ? fs.readFileSync(path.join(root, file), "latin1") : "not a file"]];
  });
}

/** Compares a proposal with what is there. problems: has to be fixed. look: for whoever approves it. */
export async function compare(base, proposal, get = ask, wait = 300) {
  const [problems, look, known, good] = [[], [], [], []];
  const [before, after] = [new Map(tree(base)), new Map(tree(proposal))];
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((file) => before.get(file) !== after.get(file));
  for (const file of changed) {
    if (after.get(file) === "not a file") return { problems: ["a link to another file is not allowed"], look, known, good };
    const ours = /^professions\/([a-z-]+)\/(names\.txt|prompts\/[^/]+)$/.exec(file);
    if (!ours || !before.has(`professions/${ours[1]}/names.txt`)) problems.push(`${JSON.stringify(file.slice(0, 100))}: only change names.txt and prompts in a section. For anything else, open an issue`);
    else if (ours[2] !== "names.txt") look.push(`${file.slice(0, 120)}: read the whole prompt. Would you give it to your own AI?`);
  }
  if (problems.length) return { problems, look, known, good };
  problems.push(...check(proposal));
  const lists = new Set(fs.readdirSync(path.join(base, "names")).filter((file) => !["removed.txt", "official-words.txt"].includes(file)).flatMap((file) => lines(path.join(base, "names", file))).map((line) => fold(line)));
  const removed = new Set(lines(path.join(base, "names", "removed.txt")).map(fold));
  const added = [];
  for (const section of sections(proposal)) {
    const [old, now] = [new Set(namesOf(base, section)), new Set(namesOf(proposal, section))];
    for (const line of old) if (!now.has(line)) look.push(`${section}: ${line} is taken away or changed. Is that right?`);
    for (const line of now) if (!old.has(line)) added.push({ section, ...readLine(line) });
  }
  if (added.length > MAX_NEW) problems.push(`there are ${added.length} new names. Send at most ${MAX_NEW} at once, so a person can look at them`);
  if (!problems.length) for (const item of added) {
    if (removed.has(fold(item.name))) { problems.push(`${item.name}: this name was removed on request`); continue; }
    if (lists.has(fold(item.name))) { known.push(item.name); continue; }
    let found;
    try { found = await lookUp(item, item.section, get); await new Promise((done) => setTimeout(done, wait)); } catch (error) { found = { look: `could not be checked (${error.message}), so open the link` }; }
    if (found.problem) problems.push(`${item.name}: ${found.problem} (${item.link})`);
    else if (found.look) look.push(`${item.name}: ${found.look} (${item.link})`);
    else good.push(item.name);
  }
  return { problems, look, known, good };
}

export function report({ problems, look, known, good }) {
  const part = (title, items) => (items.length ? `## ${title}\n\n${items.map((item) => `- ${item.replace(/[<>`[\]\r\n]/g, " ")}`).join("\n")}\n` : "");
  return [part("This has to be fixed", problems), part("A person has to look at this", look), part("Already on a list, so not needed", known), part("Checked with Wikidata: the page exists, has this name, and the person is 18 or older", good)].filter(Boolean).join("\n") || "Nothing changed.\n";
}

async function main([action, base, proposal]) {
  if (action === "build") {
    const names = community();
    const file = path.join(ROOT, "names", "community.txt");
    // Without names there is no file yet.
    if (names.length || fs.existsSync(file)) fs.writeFileSync(file, `# Names that people proposed in professions/, checked and approved. Made by scripts/contributions.mjs, so do not change this file by hand.\n# Ordinary people can have these names too: flag, never block.\n${names.join("\n")}\n`);
    console.log(`${names.length} names.`);
  } else if (action === "live") {
    const answers = [];
    for (const [name, link] of [["Lionel Messi", "https://en.wikipedia.org/wiki/Lionel_Messi"], ["Beyoncé", "https://www.wikidata.org/wiki/Q36153"], ["Someone Else", "https://en.wikipedia.org/wiki/Lionel_Messi"], ["No Such Page", "https://en.wikipedia.org/wiki/No_Such_Page_9471"]]) answers.push(await lookUp({ name, link }, "actors"));
    console.log(answers);
    if (!answers[0].ok || !answers[1].ok || !answers[2].problem || !answers[3].problem) process.exitCode = 1;
  } else if (action === "pr" && base && proposal) {
    const result = await compare(base, proposal);
    const text = report(result);
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
    if (result.problems.length) process.exitCode = 1;
  } else {
    const problems = check();
    console.log(problems.join("\n") || "Everything in professions/ looks right.");
    if (problems.length) process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
