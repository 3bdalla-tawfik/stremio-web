---
name: mistake
description: Save an agent's mistake as a shareable lesson in the project's mistakes/ folder and link it from the project's CLAUDE.md. Use when the user says "save this mistake", "add this to mistakes", "don't do this again", or runs /mistake. If you notice a mistake yourself, offer to save it first.
---

# Save a mistake

Record a wrong decision so that no agent repeats it, in this project or any other.

## Steps

1. **Understand the case.** Use the conversation and read the code involved. If it is unclear what the mistake was or what the right approach is, ask the user. Do not invent reasons or facts.
2. **Check for an existing file.** Look in `mistakes/` at the project root. If a file already covers the same mistake, update it instead of adding another.
3. **Write the file** at `mistakes/<short-kebab-case-name>.md`, using the template below. Name it after the mistake, such as `base64-images-in-database.md`. Create the folder if needed.
4. **Update `CLAUDE.md`** at the project root. Create it if it does not exist, and keep everything already in it. Add the section below if it is missing, then one line for this mistake.
5. **Report** the file path and the one-line rule to the user. Do not commit, and do not fix the code itself unless the user asks.

## Template

```markdown
# <Short title>

Applies to: <when this lesson is relevant>

## Mistake

<One or two sentences: what was done wrong.>

## Description

<What was needed, what was built, and why it looked reasonable. Add a short code example if it helps.>

## Why it was a mistake

<The concrete consequences, most important first.>

## What's the correct thing in that case

<The right approach, with an example. Say when the other approach is acceptable.>

**Rule to remember:** <one sentence>
```

## CLAUDE.md section

```markdown
## Past mistakes

Before making a design choice, check this list and read any file that matches. To save a new one, use the `mistake` skill.

- [<title>](mistakes/<file>.md): <when to read it, and the rule in a few words>
```

## Writing rules

- At most 200 lines. Shorter is better.
- Make it understandable to an agent that has never seen this project.
- Leave out project names, people, internal links, secrets and personal data, so that it can be shared. Generic code examples are fine.
- Explain the decision, not only the symptom. A typo or one-off bug does not need a file.
- Separate facts from guesses. If the reason for the mistake is not known, say so.
- Be fair: include what was right, and when the approach is acceptable.
- Check technical claims such as limits and prices, or leave them out.

## Using it in another project

Copy the relevant files from `mistakes/` and add their lines to that project's `CLAUDE.md`.
