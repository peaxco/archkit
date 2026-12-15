import { expect, it } from 'vitest'

import { forTerminal } from '../runGenerator.ts'

/** A person's terminal doesn't know the programs of the project, and "yarn a && b" finds only the first one. */
it.each([
	['drizzle-kit generate', 'yarn drizzle-kit generate'],
	['yarn routes', 'yarn routes'],
	['drizzle-kit generate && kysely-codegen', `yarn exec 'drizzle-kit generate && kysely-codegen'`],
	['yarn routes && drizzle-kit generate', `yarn exec 'yarn routes && drizzle-kit generate'`],
	['LEVEL=1 drizzle-kit generate', `yarn exec 'LEVEL=1 drizzle-kit generate'`],
	[`echo 'a' > out.txt`, `yarn exec 'echo '\\''a'\\'' > out.txt'`],
])('turns %s into a command for a terminal', (command, expected) => {
	expect(forTerminal(command)).toBe(expected)
})
