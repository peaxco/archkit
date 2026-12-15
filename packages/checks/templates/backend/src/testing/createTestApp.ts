import type { Hono } from 'hono'

import { createApp } from '#src/app/createApp.ts'
import type { Actor } from '#src/types/actor.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import type { Services } from '#src/types/services.ts'
import { createTestServices } from './createTestServices.ts'

export const WEB_ORIGIN = 'https://app.example.com'

type TestApp = { readonly app: Hono<AppEnv>; readonly services: Services }

/** The real app on a fresh database. Only the identity of the caller is chosen by the test. */
export async function createTestApp(actor: Actor | null): Promise<TestApp> {
	const services = await createTestServices()
	return { app: createApp({ services, authenticate: async () => actor, webOrigin: WEB_ORIGIN }), services }
}
