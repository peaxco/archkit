import { registerHooks } from 'node:module'

/**
 * Node doesn't read tsconfig.json, so this teaches it its paths: @/ is src/. The scripts load it before the server with
 * node --import.
 */
registerHooks({
	resolve: (specifier, context, next) =>
		next(specifier.startsWith('@/') ? new URL(specifier.slice(2), import.meta.url).href : specifier, context),
})
