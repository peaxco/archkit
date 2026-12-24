import { registerHooks } from 'node:module'

/**
 * Loaded into the tests while archkit breaks code to see whether they notice. @fast-check/vitest puts the seed in the name of
 * a property test, and picks another one in each run. fallow asks for the tests by the names of an earlier run, so it
 * wouldn't find them again. Here they all have the same seed, unless the project chose one itself.
 */
const SEED = 1

registerHooks({
	resolve(specifier, context, nextResolve) {
		const resolved = nextResolve(specifier, context)
		if (specifier !== 'fast-check' || !context.parentURL?.includes('/node_modules/@fast-check/vitest/')) {
			return resolved
		}
		const real = JSON.stringify(resolved.url)
		const seeded = `import { readConfigureGlobal as read } from ${real}
export * from ${real}
export const readConfigureGlobal = () => ({ ...read(), seed: read()?.seed ?? ${SEED} })`
		return { url: `data:text/javascript,${encodeURIComponent(seeded)}`, format: 'module', shortCircuit: true }
	},
})
