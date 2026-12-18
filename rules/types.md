# Types

The compiler is the cheapest reviewer there is. Model data so that a wrong state can't be written down, and let a
new state break the build everywhere it isn't handled yet.

## Unions instead of booleans and optional fields

Anything that has variants is a discriminated union on a string field: `status` for a state of a thing, `kind` for
what sort of thing it is. Plain records with no variants stay plain objects.

```ts
// No: which combinations are real? What when a third state comes?
type User = { email: string; isDisabled: boolean; disabledReason?: string }

// Yes: each state carries exactly what is true for it.
type User =
	| { status: 'pendingConfirmation'; id: string; email: string }
	| { status: 'active'; id: string; email: string }
	| { status: 'disabled'; id: string; email: string; disabledReason: 'abuse' | 'userRequest' }
```

Ask of each boolean: could somebody want a third answer in a year?

| Instead of                  | Write                                       |
| --------------------------- | ------------------------------------------- |
| `isHighlighted: boolean`    | `highlight: 'none' \| 'red' \| 'yellow'`    |
| `isEmailConfirmed: boolean` | `status: 'active' \| 'pendingConfirmation'` |
| `isLoading, isError, data`  | one union with `status`                     |

People often ask for a boolean by name ("add an `isHighlighted` field"). What they want is the behaviour, so build the union,
such as `highlight: 'none' | 'highlighted'`, and say so in one line. Keep the boolean only if an outside API sends it, and turn
it into a union where you parse it.

A boolean is right for a fact that can only be yes or no: `isGreaterThanZero(n)`, a local `const isLast = ...`. Biome reports
boolean fields in types, Zod schemas and Drizzle tables when their name starts like a question (`is`, `has`, `can`,
`should`, `was`, `show`, `enable`...), or when the field beside it says why: `unavailable` with `unavailableReason` allows a
reason without the state, and the state without a reason. A boolean named otherwise, such as `active: boolean`, and locals and
function results are yours to judge.

**An optional boolean has three answers already**: `native?: boolean` is true, false or missing, and no reader knows whether
missing means "no" or "nobody asked". Biome reports it in a domain's types and schemas. If missing means no, make it required
and write `false`, or `.default(false)` in a schema. If it means something else, name it: `delivery: 'native' | 'token' | 'unknown'`.
Props and options of a function may stay optional. For a field of an outside API, suppress it with that reason.

## Handle every member

- `switch` on the union, ending in `default: return notReachable(value)` from `src/utils`. A new member
  is then a type error in every place that has to decide something about it. A new backend doesn't have the file yet;
  the first switch adds it, and names it in `src/utils/index.ts`:

    ```ts
    /** Ends a switch over a union. A new member that isn't handled becomes a type error here. */
    export function notReachable(value: never): never {
    	throw new Error(`Should not be reached: ${JSON.stringify(value)}`)
    }
    ```

- To map a member to a value, use an object with `satisfies Record<Union, Value>`.
- Cases that do the same thing share a body. Never use `default` for a real case: it swallows the next member.

## Names and places

- A domain's types live in `src/domains/<domain>/index.ts`. Infer them from the Zod schema with `import type`, so type
  and validation can't disagree.
- `types/` is for types that nobody outside the domain sees. If a type describes the domain, it goes in `index.ts`.
- One file per topic, not per type, and beside the code when only one file uses it. Look for a type that says the same
  before you add one.
- **The same type, function or value is written once.** `archkit verify` reports a copy in a second file, also a type under
  another name. Keep one: in the folder both files are in, in the domain it is about, or in `src/utils` or `src/lib`.
- `readonly` on fields and arrays that nobody should change, which is nearly all of them.

## Not used

`any`, `enum`, `!`, and `as` (except `as const`). When one of these seems needed, the type is usually too wide one step
earlier: parse the value with Zod, narrow it with an `if`, or make the function generic.

A package can bring `any` in without a word: when its `.d.ts` files can't find each other, what it exports has no type, and
`skipLibCheck` hides the error. `layers/untyped-package` names such a package. Have the package fixed. Until then, `"module":
"ESNext"` with `"moduleResolution": "Bundler"` finds most of these files, which is right when a bundler builds the app.
Otherwise declare the module in `src/types`. Don't write its types again beside the code: nothing compares the two.
