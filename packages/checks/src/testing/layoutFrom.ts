import { parseArgs } from 'node:util'

import { INIT_OPTIONS, layoutOf } from '../commands/init.ts'
import type { Layout } from '../commands/projectFiles.ts'

/** The layout for flags as typed after archkit init, such as "--backend --runtime vercel". */
export function layoutFrom(command: string): Layout {
	const { values } = parseArgs({ args: command.split(' ').filter(Boolean), options: INIT_OPTIONS })
	const chosen = layoutOf(values)
	if (chosen.status === 'refused') {
		throw new Error(chosen.reason)
	}
	return chosen.layout
}
