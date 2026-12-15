import { setupServer } from 'msw/node'

import { getEnv } from '#src/env.ts'

export const API_URL = getEnv().VITE_API_URL

/** Stands in for the backend. A request without a handler fails the test. */
export const server = setupServer()
