# 0006 Valtio for shared client state

## Decision

State that several features share and that doesn't come from a backend (a theme, what is selected, a basket before
signing in) is a Valtio proxy in `state/`. Data from the backend stays in TanStack Query, form input in react-hook-form,
and steps with rules about what may come next in an XState machine.

## Why

- A proxy with the functions that change it in the same file gives one writer, and components read it with
  `useSnapshot` without selectors or providers.
- Keeping backend data out of it avoids a second copy that gets old.
- It is small enough that the rule "which kind of state goes where" matters more than the library.

## Cost

- Mutation-style updates look like plain assignments, so the rule "only the file's own functions write to it" is kept by
  review and by exporting only the proxy.
