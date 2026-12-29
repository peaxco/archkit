# 0008 Libraries choose their folders, and say where they run

2026-12-24

## Decision

A package that apps or other packages use is a project of its own kind: `{ "kind": "library", "runsIn": "anywhere" }`. It
gets the same tools and limits as an app. What differs:

- **Folders are free.** `src/domains` is optional. Where it exists, its domains follow the rules of domains, with `actions`,
  `models`, `api`, `state`, `schemas`, `utils`, `constants` and `types` as their folders.
- **`exports` in `package.json` is what is public.** It is required. Everything else in the library is private. A
  library of commands has `"exports": {}` and names them in `bin`.
- **`runsIn`** is `anywhere`, `server` or `browser`. Code may only import a library that runs where it does. There is no
  default.
- **It reads no environment variables.** Its user passes the values in.
- **It may import other libraries and contracts, and never an app.**

Files that import each other in a circle, and packages that need each other, fail in every kind of project. No comment can
excuse them.

## Why

- Seven packages of a real product were checked as they are. Without domains to put things in, the rules for folders reported
  only good code, and what was public looked unused, because no app in the same package used it.
- A library with a business of its own does have domains, and then they need the same protection as an app's.
- A frontend that uses a library made for a server ships its code to everyone, or breaks in the browser. Nothing in the code
  says which it is, so somebody has to.
- The name of an environment variable belongs to the app. A library that reads one works in one app and fails quietly in the
  next.
- With a circle, nothing can be built, tested or understood on its own, and the order in which files load decides whether it
  works. fallow sees circles between files, but runs inside one package, so `packageCycles` looks at the whole repository.

## Cost

- Nobody checks that a free folder makes sense. That is for a review.
- In a library that runs anywhere, the DOM's types are refused and so are imports of Node's modules. Node's globals, such as
  `Buffer`, are not noticed.
- When a build gives a public file another name than it has in `src`, fallow can't find it from `exports`. Name it in `entry`
  in `.fallowrc.json`.
- A dev dependency counts as one that closes a circle, also when only a test needs it. Such a test belongs in the package that
  uses both.
- React components in a package have no rules of their own yet.
