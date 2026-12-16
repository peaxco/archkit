# Forms, shared state and state machines

## Forms: react-hook-form

Always, even for one field. The rules live in a Zod schema, which is also the type:

```tsx
const { register, handleSubmit, formState } = useForm({
	resolver: zodResolver(emailFormSchema),
	defaultValues: { email: user.email },
})
```

- Fields that depend on each other are a discriminated union in the schema, so a hidden field can't hold a wrong value.
- Show a problem next to its field, with `role="alert"` or `aria-describedby`.
- An error from the backend that belongs to a field goes to that field with `setError`.
- A control without `register` (a date picker, for example) goes through `Controller`.

Install: `yarn add react-hook-form @hookform/resolvers`.

## Shared state: Valtio

For state that several features share and that doesn't come from a backend: theme, a basket before signing in, what is selected.

- One `proxy` per file in `state/`, with the functions that change it inside it: `themeState.choose(theme)`. Nobody else
  writes to it, and the file exports only the proxy.
- Read with `useSnapshot` in a component, and from the proxy itself in functions.
- Keep a union in a field of the proxy (`{ theme: 'dark' }`), or replace the whole state, so half a change is never visible.
- What you load from storage is outside data: `safeParse` it. See `themeState.ts` in the example.

Install: `yarn add valtio`.

## Steps with rules: XState

Use a machine when there are steps and not every step may follow every other: signing in, paying, an upload that can be paused.
The sign is a second `useState` that only makes sense together with the first.

- The machine is pure, in `state/<name>Machine.ts`. Requests are actors with a name, connected in the hook with `provide()`.
  So the machine is tested without a backend.
- The feature switches on `snapshot.value` and ends in `notReachable`.
- A property test fits well: send events in any order and check what must always hold. See `signInMachine.prop.test.ts`.

One step with a loading state doesn't need a machine: that's a mutation.

Install: `yarn add xstate @xstate/react`.
