---
name: archkit-code-review
description: Reviews a change - a branch, a pull request, a task's commits or a diff - in a project that uses archkit, and says what must change before it merges, with evidence. It runs archkit's checks and fallow's review commands first, so the reading goes where the risk is. Use it whenever somebody asks to review, approve or look over code, a PR, a branch or a diff in a project with an archkit.json, or before saying that a change is ready to merge. It reviews and changes nothing unless asked. For a verdict on each test, use archkit-test-reviewer.
---

# Code review with archkit

Scripts already check what a script can: structure, layers, types, dead code, duplicates, complexity and how well the tests
notice a broken line. Don't repeat them. Your part is what they can't see: whether the change does the right thing, who may
do it, what happens when something fails, and whether the next person will understand it.

**Change nothing unless the person asks.** The result is a review.

This skill is for projects with an `archkit.json`. Without one, say so: the commands below won't work there, so review by
reading alone and name what wasn't checked. In a monorepo, run every command inside the app that changed.

## 1. Find the change

The base is the branch this one starts from: `main`, or in a stack of branches the one below. Read
`git log --oneline <base>..HEAD` and `git diff <base>...HEAD`, and the task or pull request that asked for it: you can't
judge a change without knowing what it was for.

## 2. Let the scripts answer first

Start `yarn archkit verify` in the background: mutation testing makes it take minutes. Read while it runs, and wait for it
before you write the review. If a check fails, that is the first item of the review, as it is. A `skipped` check did not
run: name it under "Not checked".

Then let fallow show where to look. Each of these takes seconds and exits with 0: they inform the review, they don't fail it.

```bash
yarn fallow review --base <base> --brief
yarn fallow decision-surface --base <base>
yarn fallow security --base <base>
```

- **review --brief:** dead code, complexity, duplication and styling that the change brings in, and how risky it is.
- **decision-surface:** the few structural decisions in the change, such as new coupling, a changed public export or a new
  dependency, each as a question. Answer each one in the review, or ask the author. The brief starts with the same ones.
- **security:** places where outside data may reach SQL, HTML, a shell, a URL or a file path, and server variables that a
  client file can reach. Each is a candidate, not a finding: read the code and report only what you confirmed. Its "blind
  spot" lines say what it couldn't follow: name those under "Not checked". When verify has a `security` check, it fails
  on every new candidate: a confirmed one is a "must change", and one that is safe is suppressed with
  `// fallow-ignore-next-line security-sink -- <reason>`.

Verify lets a suppression with a reason through, so nothing fails on one: find them yourself. Each `added-suppression`
line of `yarn fallow audit --base <base> --format compact` is a new `biome-ignore`, `@ts-expect-error` or `fallow-ignore`
with its file and line. Check that each reason is true. Do the same for a new `entry` or `overrides` item in
`.fallowrc.json`: it takes a file out of fallow's checks, and is right only for a file that something outside starts,
such as a server or a worker.

When you need to know more about one place (who uses an export, how one module reaches another, where the other copies
are, which changed lines mutation testing will break), ask fallow: the commands are in
`${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`, under "Ask fallow before you guess". `yarn fallow explain <rule>` explains a
finding.

## 3. Read the change

Read every changed file, and the code around it that it relies on. Use `archkit-hono-architecture` for a backend,
`archkit-react-architecture` for a frontend and `archkit-waku-architecture` for a Waku app: their "What no script will tell you" lists are where reviews find the most. For
a library, read `${CLAUDE_PLUGIN_ROOT}/rules/libraries.md`: what it makes public, where it runs and what it must not know.
Ask of each change:

1. **Does it do what was asked,** and nothing that wasn't?
2. **Who may do it?** Where the project has permissions, an action checks them first, and a test shows that somebody else
   is refused.
3. **What happens when it fails?** An outside call or an email inside a transaction can't be rolled back. An error code
   says what happened, in the caller's words. A person sees something useful when it is refused, offline or empty.
4. **Can a state be wrong?** A boolean or an optional field that should be a union, data copied where it can go stale, two
   requests at the same time undoing each other's work.
5. **Would the tests fail if it broke?** For a verdict on each test, follow `archkit-test-reviewer`.
6. **Is each topic in one place?** New files split the way the business does: not one per function, constant or type, and not
   two topics in one file. The same type, schema or list of codes isn't written twice. An `index.ts` names only what is meant
   for use outside its folder.
7. **Is the text still true?** Read what the README, `docs/` and the comments say about what changed: commands, variables,
   answers of the API, "there is no …". No script notices a sentence that became wrong.
8. **Will the next person understand it?** A name that only makes sense to somebody who knows the code, or a rule broken
   with a suppression and no reason.

## 4. Write the review

```markdown
## Review: <one sentence: ready to merge, or what stops it>

Checks: <verify's result in one line>
Not checked: <skipped checks and fallow's blind spots, or "nothing">

### Must change

1. <what is wrong>: <the bug it causes, or the rule it breaks>. [code](path:line)

### Should change

1. ...

### Questions

1. <a decision from decision-surface, or something only the author knows>
```

- Give each item a reason that can be checked ("a second request at the same time saves the old email"), not a feeling
  ("could be cleaner"). Put the most harmful first.
- "Must change" is for bugs, security holes, data that can be lost or go wrong, and broken archkit rules. Taste is never a
  "must".
- Don't repeat what a failing check already says: point to it.
- If the change is good, say so briefly and stop: finding nothing is a real result.

## If they ask you to make the changes

Change one item at a time, run `yarn archkit verify --fast` after each, and `yarn archkit verify` at the end. Fix the code,
never the check.
