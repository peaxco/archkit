import { z } from 'zod'

/**
 * The address of the web app, without a path. Only http and https: "localhost:5173" is a valid URL too, but its origin is
 * the text "null", which browsers also send for a sandboxed page of any other site.
 */
export const webOriginSchema = z.url({ protocol: /^https?$/ }).transform(url => new URL(url).origin)
