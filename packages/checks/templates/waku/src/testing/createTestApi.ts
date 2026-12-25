import { createApi } from '@/app/createApi.ts'
import { runInScope } from '@/lib/request/index.ts'

import { createTestScope } from './createTestScope.ts'

/** The app's own addresses, without a server: request('/api/…') answers as the app would. */
export async function createTestApi(sent: Parameters<typeof createTestScope>[0] = {}) {
	const { scope } = await createTestScope(sent)
	const api = createApi()
	const request = (path: string, init: RequestInit = {}) => runInScope(scope, async () => api.request(path, init))
	return { request, scope }
}
