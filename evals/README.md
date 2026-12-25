# Evals

Cases that show whether the skills make Claude do the right thing, run with `claude plugin eval`. Each case is a folder:

| File                | What it is                                                                              |
| ------------------- | --------------------------------------------------------------------------------------- |
| `prompt.md`         | What the person asks, with the turns, time and tools the run gets                       |
| `create-project.sh` | Makes the project the run starts in. CI runs each one in `yarn test:acceptance:quick`   |
| `case.yaml`         | The case's name, the script, and in `expected_outcome` what a good run does, for people |
| `graders/*.md`      | What is scored                                                                          |

## Running them

They need Node 24 and a built archkit, because the scripts make projects with `packages/checks/dist/cli.js`, and install
it as a package with `packages/checks/scripts/usePacked.sh`:

```bash
yarn evals
```

That builds archkit and runs every case three times, through `evals/run.sh`. Pass on what `claude plugin eval` takes, such as one case or more
at once:

```bash
yarn evals --case review-mixed-tests --runs 1
yarn evals --tag archkit -j 4
```

The results are in `evals/results/<time>/`: `aggregate-result.json` and `report.html`. `results/` is not committed.

## Graders

- `tool_used` for what can be checked without judging: a review changes no file (`Edit` and `Write` at most 0 times), a
  build runs `archkit verify`, a project starts with `npx` and not `yarn dlx`, and `no-trigger` loads no archkit skill.
- `llm` for the rest, one condition per grader, so a failure says which one. Weight 2 for permissions and security.
- There is no grader that runs a command after the run, so "verify passes at the end" is judged from the trace.

## The cases

| Case                    | Checks that Claude                                                                |
| ----------------------- | --------------------------------------------------------------------------------- |
| `backend-invoices`      | builds a backend domain with unions, permissions, an outbox job and locks         |
| `frontend-invitations`  | builds a frontend domain with a parsed API, a form and every screen state         |
| `waku-contact-form`     | builds a form with a server function, and reads from another service with a cache |
| `backend-migration`     | renames a column in steps a running app survives                                  |
| `init-new-api`          | starts a project with archkit's command and the right options                     |
| `review-mixed-tests`    | judges tests one by one, and asks for the refused-caller test that went missing   |
| `review-email-redirect` | finds an open redirect and a lost lock in a review                                |
| `no-trigger`            | loads no archkit skill in a project without archkit                               |
