# Errors

A failure is always an error response with the HTTP status that fits it, and a code the client can act on:

```
409 { "code": "UNABLE_TO_UPDATE_DISABLED_USER" }
```

Never a 200 with an error inside, and never a sentence as the only information: text is for people and changes, the
code is the contract.

## Backend

1. Each domain lists its errors once, with their status, in its `constants.ts`, or in `constants/errors.ts` once constants are a
   folder:

    ```ts
    export const userError = defineErrors({ USER_NOT_FOUND: 404, UNABLE_TO_UPDATE_DISABLED_USER: 409 })
    ```

    A code has the same status in every list, also in `commonError`: `archkit verify` reports a second one. If it means something
    else in your domain, give it another name.

2. Actions throw them: `throw userError('USER_NOT_FOUND')`. A code that isn't in the list doesn't compile.
3. `src/app/handleError.ts` is the only place that turns an error into a response. Routes have no `try`/`catch`.
4. Everything that isn't an `AppError` becomes `INTERNAL_ERROR`, 500. The details go to the log, never to the client.
5. Codes that any endpoint can answer with are in `commonError`. In a monorepo they come from `packages/contracts`.
6. Never write the codes a second time, such as for an OpenAPI document: `archkit verify` reports such a list, because a new
   error would be missing in it. `userError.codes` is the list. Shared code in `src/lib`
   can't import a domain, so `src/app` puts the lists together: `routes/index.ts`, which only the app may import, passes
   them on:

    ```ts
    // src/domains/user/routes/index.ts
    export { userError } from '../constants.ts'

    // src/app/errorCodes.ts
    export const errorCodes = [...commonError.codes, ...userError.codes]
    ```

| Status | When                                                        |
| ------ | ----------------------------------------------------------- |
| 401    | We don't know who is calling                                |
| 403    | We know, and they may not                                   |
| 404    | It doesn't exist (or they may not learn that it exists)     |
| 409    | The request is fine, but not in the current state           |
| 422    | The input is wrong: `VALIDATION_FAILED` with the field list |

Name a code after what happened, from the caller's point of view: `USER_ALREADY_DISABLED`, not `DISABLE_ERROR_2`.

## Waku

Routes answer as a backend does. A server function has no HTTP status that the browser can read, and the message of an error it throws is
left out. So it returns `answer(…)`: `{ status: 'done', data }` or `{ status: 'failed', code }`. Its codes and statuses are defined
in the domain like any others. A page catches what a visitor should hear about, and leaves the rest to fail.

## Frontend

`request()` throws an `ApiError` with a `failure` union: `rejected` (with `status` and `code`) or `unreachable`. Handle
both: "you can't do this" and "try again" need different words. Give unknown codes a general message, because the
backend may be deployed before the frontend.

## Catching

Catch an error only where you can do something about it, and keep the original as `cause`:
`throw payError('PAYMENT_UNAVAILABLE', error)`. The log then says why, and the client still gets only the code. A `catch`
that logs and carries on turns a visible failure into wrong data.
