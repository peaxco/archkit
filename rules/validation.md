# Validation

TypeScript believes whatever you tell it about data from outside. So outside data is `unknown` until a Zod 4 schema
has read it.

**Outside** means: every part of a request (body, form, params, query, headers, cookies), WebSocket messages, responses of every API (your own too), environment variables,
localStorage, URL params, the arguments of a server function, files, queue messages and `jsonb` columns.

- `JSON.parse` gives back `any`, which fits every type. Give it straight to a schema, or declare its result as `unknown`.
  On Cloudflare Workers, the same goes for `response.json()`: it takes whatever type you expect.
- A message (`event.data`) and `history.state` are `any` too. The same goes for what a package returns as `any`.
- A type between `<` and `>` checks nothing: `axios.get<User>(url)` and `MessageEvent<User>` are only a promise. Write `unknown`
  there.
- In a route, read `c.req.valid('query')` after `validate('query', schema)`. It also takes `json`, `param`, `form`, `header` and
  `cookie`. Header names in the schema are in lower case, and a file in a form is `z.file()`. What `c.req.query()`,
  `c.req.header()` and `getCookie()` give is unchecked. The same goes for `c.req.raw.headers`, `formData()` and `searchParams`.
  You may ask whether something is there: `c.req.header('X-Debug') ? 1 : 0`.
- A list in a form or query needs a schema for one value too. Hono gives plain text for one value, a list for several, and
  nothing for none. A test with two values doesn't find this:
  `z.preprocess(tags => (tags === undefined ? [] : [tags].flat()), z.array(z.string()))`
- Parse once, at the edge, and pass the typed value on. Don't check the same thing again deeper inside.
- `parse` when wrong data is a bug or an outage. `safeParse` when wrong data is normal and you have an answer for it,
  such as an old value in localStorage.
- Use discriminated unions in schemas too (`z.discriminatedUnion('status', [...])`). See [types](types.md).
- `archkit verify` finds the ways that people use every day. It doesn't see data that is cut out of a text, such as
  `c.req.url.split('=')`, or that has an unusual name, such as `event.detail`. So a passing check is no proof, and a review
  still asks where data came from.
- Zod 4 has top-level formats: `z.email()`, `z.uuid()`, `z.url()`, `z.iso.datetime()`, `z.int()`.

## The contract between backend and frontend

- **Monorepo:** schemas and error codes that both sides need live in `packages/contracts`. The backend validates
  with them and the frontend parses responses with them.
- **No shared package, or somebody else's API:** the client writes its own schema with only the fields it uses.
  The backend may then add fields without breaking anything, and a field you need can't vanish unnoticed.

## Environment

`src/env.ts` holds `envSchema` and is the only file of the app that reads the environment. `.env.example` lists
exactly the same variables (`archkit verify` compares them).

- Node parses at startup, so a wrong variable stops the deploy and not the first customer.
- Cloudflare Workers and Vercel parse on first use: they have no startup of their own.
- In a Waku app `env.ts` is for the server and parsed on first use. What the browser may know is in `src/publicEnv.ts`, from
  `import.meta.env.WAKU_PUBLIC_…`. The build reads those from its own environment or `.env`, not from `.dev.vars`.
- In the frontend everything in `env.ts` is public. The build fails when a variable is missing.
- A script in `scripts/` that a person runs by hand, such as a smoke test of a deployment, is not the app: it reads its
  own variables from `process.env` and checks them with a schema. It is outside the boundary zones, and no test has to
  import it. The type check does cover it: `scripts` is in `include` in `tsconfig.json`.
