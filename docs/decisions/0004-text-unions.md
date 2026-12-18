# 0004 Text unions, not enums

## Decision

A value with a few named states is a union of strings: `'active' | 'disabled'` in TypeScript, `z.enum([...])` in a schema,
`text({ enum: [...] })` in a Drizzle table. TypeScript's `enum` and Postgres enums are not used. A boolean that answers
"which state is it in?" is a union too.

## Why

- A string union is what JSON carries, so the type, the schema, the column and the wire agree without a mapping.
- `switch` with `notReachable` makes a new member a type error everywhere a decision is made about it.
- Adding a value to a text column needs no migration; adding one to a Postgres enum does, and removing one is hard.
- A boolean field gets a third answer sooner or later, and then every `if` on it is wrong in silence.

## Cost

- The database doesn't refuse an unknown value by itself; the schema at each edge does.
- A rename of a member is a data migration, as it would be with an enum.
