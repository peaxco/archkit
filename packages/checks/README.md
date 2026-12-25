# @peax/archkit

The `archkit` command: it starts Hono, React and Waku projects with the archkit architecture, and checks that they keep to it.

## Start a project

In an empty folder:

```bash
npx -y -p @peax/archkit archkit init --backend
```

| Flags                                | You get                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `--backend`                          | One Hono service                                                                  |
| `--frontend`                         | One React app                                                                     |
| `--waku`                             | One Waku app on Cloudflare: pages, server functions and API routes in one         |
| `--monorepo --backend --frontend`    | `apps/api`, `apps/web`, and `packages/contracts` for both                         |
| `--library --runs-in <place>`        | A package that others use, which runs `anywhere`, on a `server` or in a `browser` |
| `--runtime node\|cloudflare\|vercel` | Where a backend runs. `node` is the default                                       |
| `--database`                         | Postgres with Drizzle, migrations and PGlite tests                                |

The project gets this package as a dev dependency, its configs written out in full, git hooks and a CI workflow.

## Commands

| Command                      | What it does                                           |
| ---------------------------- | ------------------------------------------------------ |
| `yarn archkit verify`        | Every check: setup, structure, layers, tools and tests |
| `yarn archkit verify --fast` | Leaves out tests, browsers and mutation testing        |
| `yarn archkit test-facts`    | Lists every test, and where to look in a review        |
| `yarn archkit test-verdicts` | Adds up a review's verdicts                            |

You need Node 24.15 or newer and Yarn 4. The skills that teach an AI this architecture come as the Claude plugin
`archkit-skills`, from the archkit repository.

## License

[Apache 2.0](LICENSE)
