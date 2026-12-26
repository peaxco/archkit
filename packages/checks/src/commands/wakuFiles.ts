import path from 'node:path'

import { backendTemplates } from './layout.ts'
import { planFiles } from './templates.ts'
import type { WakuApp } from './layout.ts'
import type { FilePlan, Replacements } from './templates.ts'

/** What a Waku app takes from a backend as it is: files, and folders with a slash at the end. */
const FROM_BACKEND = [
	'drizzle.config.ts',
	'src/app/__tests__/handleError.test.ts',
	'src/app/handleError.ts',
	'src/db/',
	'src/lib/errors/',
	'src/lib/logger/',
	'src/lib/validation/__tests__/validate.prop.test.ts',
	'src/lib/validation/__tests__/validate.test.ts',
	'src/lib/validation/validate.ts',
	'src/testing/createTestDb.ts',
	'src/testing/createTestServices.ts',
	'src/testing/setup.ts',
	'src/types/services.ts',
]

/** A whole repository, or one workspace of a monorepo in this folder. */
export function planWaku(
	base: 'repo' | 'workspace',
	{ database }: WakuApp,
	replacements: Replacements,
	folder = '',
): FilePlan {
	const backend = planFiles(backendTemplates({ runtime: 'cloudflare', database }), replacements)
	return new Map([
		...[...backend]
			.filter(([file]) => FROM_BACKEND.some(start => file.startsWith(start)))
			.map(([file, text]) => [path.posix.join(folder, file), text] as const),
		...planFiles([base, 'waku', ...(database ? ['waku-database'] : [])], replacements, folder),
	])
}
