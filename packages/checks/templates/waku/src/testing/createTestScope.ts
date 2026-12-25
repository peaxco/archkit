import type { RequestScope } from '@/lib/request/index.ts'

import { createTestServices } from './createTestServices.ts'

type Sent = { readonly cookies?: Readonly<Record<string, string>> }

/** A request for runInScope(), which remembers what the code under test did with it. */
export async function createTestScope({ cookies = {} }: Sent = {}) {
	const current = new Map(Object.entries(cookies))
	const done: string[] = []
	const scope: RequestScope = {
		services: await createTestServices(),
		headers: new Headers(),
		cookie: name => current.get(name),
		setCookie: (name, value, settings) => {
			if (settings?.maxAge === 0) {
				current.delete(name)
			} else {
				current.set(name, value)
			}
		},
		refresh: () => done.push('refresh'),
		redirect: to => done.push(`redirect ${to}`),
		notFound: () => done.push('notFound'),
	}
	return { scope, done }
}
