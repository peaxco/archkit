import { vi } from 'vitest'

/** Stands in for other services, and for Cloudflare's cache, until the end of the test. */
export function fakeNetwork() {
	const answers = vi.fn<typeof fetch>()
	const kept = new Map<string, Response>()
	const cache = {
		match: (url: URL) => Promise.resolve(kept.get(url.href)?.clone()),
		put: (url: URL, answer: Response) => Promise.resolve(kept.set(url.href, answer)),
	}
	vi.stubGlobal('fetch', answers)
	vi.stubGlobal('caches', { open: () => Promise.resolve(cache) })
	return { answers, kept }
}
