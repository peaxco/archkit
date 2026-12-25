import { defineErrors } from '../errors/index.ts'

/** Another service failed us. The cause says how, for the log. */
export const upstreamError = defineErrors({ UPSTREAM_UNAVAILABLE: 503, UPSTREAM_FAILED: 502 })
