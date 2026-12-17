# Lists: paging, limits, order

An endpoint that returns a list returns one page of it. A table only grows, and a list without a limit is an outage that
waits for enough rows.

## The request

```ts
const query = z.object({
	limit: z.coerce.number().int().min(1).max(100).default(20),
	cursor: z.string().optional(),
})
```

`limit` has a maximum, so no caller can ask for the whole table. `cursor` is what the last page gave back, and nothing
else: the caller doesn't build it.

## The answer

```ts
type Page<Item> = { readonly items: readonly Item[]; readonly next: string | null }
```

`next` is null on the last page. There is no total: counting every row is as slow as reading them, and the count is wrong
by the time the next page is read. If a screen needs one, it is an endpoint of its own, and a number that may be old.

## The query

Page by a cursor, not by an offset. With `offset`, the database reads and drops every row before the page, and a row that
is added or removed meanwhile makes the next page skip or repeat one.

- Order by something that never changes and is unique: `createdAt` with `id` behind it for rows made in the same instant.
- The cursor is the last row's `createdAt` and `id`, encoded as one string (base64url of JSON). Parse it with a schema
  when it comes back, like any input: a cursor that can't be read is `VALIDATION_FAILED`, not a 500.
- The model reads `limit + 1` rows. With more than `limit`, there is a next page, and the extra row is not returned.
- An index on the order, such as `(user_id, created_at, id)`, so each page is a short read and not a sort of the table.

The model takes the cursor and the limit, and the action makes `next`: the model knows SQL, the action knows the answer.

## Filters

A filter is a field of the same query schema, such as `status: z.enum([...]).optional()`. The cursor stays valid only for
the same filter: say in the route's test what happens when they differ.

## Testing

One test with `limit + 1` rows checks the second page and that `next` is null after it. One test adds a row between two
pages and checks that no row is skipped or repeated.
