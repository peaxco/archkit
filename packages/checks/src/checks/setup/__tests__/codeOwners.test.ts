import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { BACKEND, createProject } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { checkCodeOwners } from '../codeOwners.ts'
import { setup } from '../setup.ts'

const FILES = [
	'.github/workflows/verify.yml',
	'README.md',
	'src/app/pins.ts',
	'src/a b/c.ts',
	'src/domains/x/utils/y.ts',
]

const lines = (text: string) => checkCodeOwners('CODEOWNERS', text, FILES).map(({ line }) => line)

it.each([
	'*',
	'*.md',
	'pins.ts',
	'/src/app/pins.ts',
	'src/app/pins.ts',
	'/src/app',
	'/src/app/',
	'app/',
	'/src/**/y.ts',
	'/src/domains/*/utils/',
	'**/utils',
	'/src/a\\ b/',
	'.github/',
	'/.github/workflows/*.yml',
])('finds the files of %s', pattern => {
	expect(lines(`${pattern} @team`)).toEqual([])
})

it.each(['/pins.ts', '/app/', 'src/app/pin.ts', '/src/app/pins', '/src/*/y.ts', '*.yaml', 'README.md/', '/srcXapp'])(
	'reports that %s has none',
	pattern => {
		expect(lines(`* @team\n${pattern} @team`)).toEqual([2])
	},
)

it('skips comments, empty lines and sections', () => {
	expect(lines('# gone.ts\n\n  \n[Payments] @team\n^[Docs]\n')).toEqual([])
})

it('reports a line without owners too', () => {
	expect(lines('/gone.ts')).toEqual([1])
})

it('is part of setup, for the first file that counts', () => {
	const project = createProject(BACKEND, { '.github/CODEOWNERS': '/gone.ts @a', CODEOWNERS: '/other.ts @a' })
	const result = setup(project)
	const found = result.status === 'failed' ? result.findings.filter(({ rule }) => rule === 'setup/code-owners') : []
	expect(found.map(({ file, line }) => `${file}:${line}`)).toEqual(['.github/CODEOWNERS:1'])
})

it('knows files that are committed in a folder the checks skip', () => {
	const { project } = createRepository(BACKEND, {
		CODEOWNERS: '/.yarn/releases/ @a\n/.yarn/patches/ @a',
		'.yarn/releases/yarn.cjs': '',
	})
	const result = setup(loadProject(project.root))
	const found = result.status === 'failed' ? result.findings.filter(({ rule }) => rule === 'setup/code-owners') : []
	expect(found.map(({ line }) => line)).toEqual([2])
})
