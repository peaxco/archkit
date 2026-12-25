import adapter from 'waku/adapters/cloudflare'

import { createApi } from './app/createApi.ts'
import { createServices } from './app/createServices.ts'
import { withApi } from './app/withApi.ts'
import { withRequestScope } from './app/withRequestScope.ts'
import { env } from './env.ts'
import { router } from './router.ts'

/** Each request goes through these first, in this order. */
export default adapter(router, {
	middlewareFns: [() => withRequestScope(() => createServices(env())), () => withApi(createApi())],
})
