import { setupServer } from 'msw/node'

/** Stands in for the backend. A request without a handler fails the test. */
export const server = setupServer()
