import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

/** A file of .github, without its comments. */
const read = (file: string) =>
	readFileSync(path.resolve(import.meta.dirname, '../../../../.github', file), 'utf8')
		.split('\n')
		.filter(line => !/^\s*#/.test(line))
		.join('\n')

const [top = '', all = ''] = read('workflows/publish.yml').split(/^jobs:\n/m)
/** The text of each job, by name. */
const JOBS = new Map(
	all.split(/^ {4}(?=\S)/m).flatMap(job => {
		const name = /^([\w-]+):/.exec(job)?.[1]
		return name === undefined ? [] : [[name, job] as const]
	}),
)
/** Whatever runs code of the repository or of a package. */
const RUNS_CODE = /\byarn\b|\bnpx\b|\bcorepack\b|\bnpm (?:ci|install|i|run|exec)\b|(?<![-\w])node\s|uses: \.\//

const jobsWith = (text: RegExp) => [...JOBS].filter(([, job]) => text.test(job)).map(([name]) => name)

it('gives the right to publish, and to push, to one job each', () => {
	expect([...JOBS.keys()]).toEqual(['pack', 'acceptance', 'publish', 'tag'])
	expect(top).toMatch(/^permissions:\n {4}contents: read\n/m)
	expect(top).not.toContain('write')
	expect(jobsWith(/id-token: write/)).toEqual(['publish'])
	expect(jobsWith(/environment:/)).toEqual(['publish'])
	expect(jobsWith(/contents: write/)).toEqual(['tag'])
})

it('runs no code of a package where it may publish or push', () => {
	expect(jobsWith(RUNS_CODE)).toEqual(['pack', 'acceptance'])
})

it('leaves no token in the checkout of a job that needs none', () => {
	expect(jobsWith(/actions\/checkout@/)).toEqual(['pack', 'acceptance', 'publish', 'tag'])
	expect(jobsWith(/persist-credentials: false/)).toEqual(['pack', 'acceptance', 'publish'])
})

it('publishes the tarball that was packed before any package without a lockfile ran', () => {
	expect(JOBS.get('pack')).not.toContain('test:acceptance')
	expect(JOBS.get('publish')).toMatch(
		/echo "\$SHA256 {2}\$RUNNER_TEMP\/package\/\$TARBALL" \| sha256sum --check --strict\n\s+npm publish "\$RUNNER_TEMP\/package\/\$TARBALL" --provenance --ignore-scripts\n/,
	)
})

it('runs npm outside the downloaded folder, whose .npmrc nobody checked', () => {
	const publish = JOBS.get('publish')
	expect(publish).toMatch(/^\s+path: \$\{\{ runner\.temp \}\}\/package$/m)
	expect(publish).toMatch(/^\s+working-directory: \$\{\{ runner\.temp \}\}$/m)
	expect(publish?.match(/working-directory:/g)).toHaveLength(1)
	expect(publish).not.toMatch(/\bcd\b/)
})

it('packs without the cache that the acceptance tests of other runs can write to', () => {
	const setup = read('actions/setup/action.yml')
	expect(setup.match(/actions\/cache/g)).toHaveLength(1)
	expect(setup).toMatch(/- uses: actions\/cache@\S+\n\s+if: inputs\.cache == 'true'\n/)
	expect(JOBS.get('pack')).toMatch(/- uses: \.\/\.github\/actions\/setup\n\s+with:\n\s+cache: "false"\n/)
	expect(JOBS.get('pack')).not.toContain('actions/cache')
})
