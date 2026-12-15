import type { Hono } from 'hono'

import { createApp } from '@/app/createApp.ts'
import type { AppEnv } from '@/types/appEnv.ts'
import type { Services } from '@/types/services.ts'

import { createTestServices } from './createTestServices.ts'
import { WEB_ORIGIN } from './WEB_ORIGIN.ts'

type TestApp = { readonly app: Hono<AppEnv>; readonly services: Services }

/** The real app with test services. */
export async function createTestApp(): Promise<TestApp> {
	const services = await createTestServices()
	return { app: createApp({ services, webOrigin: WEB_ORIGIN }), services }
}
