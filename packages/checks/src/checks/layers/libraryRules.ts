import { isBuiltin } from 'node:module'

import { isForTests } from '../../lib/project.ts'
import type { ParsedFile } from '../../lib/ast.ts'
import type { Place } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

/** A browser has none of Node's modules, and a library that runs anywhere also runs there. Tests run in Node. */
export function checkNodeModules({ file, imports }: ParsedFile, runsIn: Place): Finding[] {
	if (runsIn === 'server' || isForTests(file)) {
		return []
	}
	return imports
		.filter(({ specifier, kind }) => kind === 'value' && isBuiltin(specifier))
		.map(({ specifier, line }) => ({
			rule: 'layers/server-only-module',
			file,
			line,
			message: `${specifier} exists only on a server, and this library says that it runs ${runsIn === 'browser' ? 'in a browser' : 'anywhere'}.`,
			fix: 'Take what it gives as an argument. Or set "runsIn": "server" in archkit.json, and no frontend can use the library.',
		}))
}
