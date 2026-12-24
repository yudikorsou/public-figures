# How you can help

People pretend to be someone famous to scam others. This list helps websites to notice that. You can add names yourself or with your AI.

## Ways to help

- **Collect names with your AI.** Choose a [profession](professions/README.md) and copy the prompt.
- **Add one name.** [Fill in the form](https://github.com/yudikorsou/public-figures/issues/new?template=name.yml).
- **Share a better prompt.** Add it to the `prompts` folder of a section, or [use the form](https://github.com/yudikorsou/public-figures/issues/new?template=prompt.yml).
- **Report a trick.** Do you see a new way in which people write a famous name? [Tell us how it works](https://github.com/yudikorsou/public-figures/issues/new?template=trick.yml). Do not name the account.
- **Remove a name.** [Ask for it](https://github.com/yudikorsou/public-figures/issues/new?template=remove.yml). Never put an ID or other private documents on GitHub.

## Rules for names

1. One per line: `Name | https://link`. The link shows that this is a well-known person.
2. Only people that the public knows well. No private people.
3. Nobody under 18. When you are not sure, leave the name out.
4. No ordinary first name or last name on its own.
5. Only the name. Nothing else about the person.
6. At most 100 names in one pull request.
7. Do not copy from databases that do not allow it, such as Transfermarkt and IMDb. Good sources are Wikipedia, Wikidata, MusicBrainz and official websites.

By sending something you agree that everyone can use it for anything ([CC0](LICENSE)).

## Rules for prompts

A prompt is given to the AI of other people. So it has to be easy to read, and it can only ask to look for names. No commands, no code, no hidden text, nothing about passwords or keys. Make a file in `professions/<section>/prompts/`, like `winners-of-prizes.md`:

```text
# Winners of music prizes in Africa

Made by: your GitHub name
Works well with: the AI you used
What it finds: one sentence

## Prompt

The text of the prompt.
```

## What happens then

1. A check looks at the form of every line. For links to Wikipedia and Wikidata it also checks that the page exists, has that name, and is about someone of 18 or older.
2. A person looks at everything that a check cannot see, and approves it or not.
3. Approved names go to [`names/community.txt`](names/community.txt), a list that is only meant to flag. Only the owner moves a name to `names/closed.txt`.

To run the check yourself: `npm run check`, with Node.js 20 or newer.
