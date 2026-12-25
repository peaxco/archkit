# Testing a Waku app

Everything but the browser tests runs in Node, without a build of Waku. `createTestScope()` stands in for the request, and
`runInScope()` runs code inside it.

| What              | How                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| An action         | With `createTestServices()`. Rules and permissions are tested here                                      |
| A server function | `await runInScope(scope, () => changeDraftFunction(input))`: the answer, a refused visitor, wrong input |
| A page            | `renderToStaticMarkup(await runInScope(scope, () => DraftPage({ params: { id } })))`                    |
| A route           | `const { request, scope } = await createTestApi()`, then `request('/api/draft/…')`                      |
| A feature         | In a file that starts with `// @vitest-environment jsdom`, with Testing Library                         |
| Another service   | `fakeNetwork()`: it stands in for the network and for Cloudflare's cache                                |
| The built app     | `*.e2e.ts` in the domain's `__tests__/`. Playwright builds it and runs it as Cloudflare would           |

- `createTestScope()` also gives `done`, a list of what the code did with the request: `['refresh']`, `['redirect /login']`,
  `['notFound']`.
- **A feature calls the real server function.** Render it and click inside `runInScope()`, with a real test database behind it.
  Don't replace the server function: the test would pass while the two don't fit together.
- **A page is an `async` function,** so call it and render what it returns. A component inside it that is `async` too can't be
  rendered that way. Load the data in the page, and give the component props.
- **A test of the page is no test of the permission.** Call the server function or the action as somebody who may not.
- **End-to-end tests** find what no other test can: a page that is static by mistake, and code that works in Node but not on
  Cloudflare. One for each important path is enough. They use `.env.test`.
