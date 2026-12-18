import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

const read = (file: string) => JSON.parse(readFileSync(path.resolve(import.meta.dirname, file), 'utf8'))

/** The skills name commands and rules of the package, so both are released as one version. */
it('gives the Claude plugin the version of the package', () => {
	expect(read('../../../../.claude-plugin/plugin.json').version).toBe(read('../../package.json').version)
})
