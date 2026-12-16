# Testing the frontend

## A feature

Show the real feature with a fake backend, and do what a person does:

```tsx
server.use(http.get(`${API_URL}/user/${ID}`, () => HttpResponse.json(USER)))
renderWithQueries(<UserProfile id={ID} />)
await userEvent.click(await screen.findByRole('button', { name: 'Change' }))
```

- msw answers at the network, so your api functions, schemas and hooks are all part of the test. Don't fake a hook or `request()`.
- A request without an answer fails, so a forgotten one can't hide.
- Find things by role and name, as a screen reader does. If that's hard, the feature is hard to use.
- Check what it says, not only that something is there. fallow reports tests that only check `toBeDefined`.
- For each feature: the data, a refusal, and what must not be possible.

## Screenshots

`*.visual.test.tsx`, for components whose look is the point. Give it fixed data: no dates, no chance.

```tsx
const screen = await render(<UserCard user={USER} />)
await expect(screen.getByRole('article')).toMatchScreenshot('active')
```

Run them only with `yarn test:visual`. Its `scripts/visual.ts` uses Chrome in Docker, so the pictures are the same on every
machine. When a change is meant, run `yarn test:visual:update` and look at the new picture before committing it.

## End-to-end

`*.e2e.ts` in the domain's own `__tests__`, for the few journeys that must never break. They run in Chrome against the built
app with a fake backend. Each one ends with the accessibility check:

```ts
expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
```

Wait for what a person would see. Never wait for a time.
