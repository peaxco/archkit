import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { findBase } from '../../../lib/git.ts'
import { run } from '../../../lib/run.ts'
import { BACKEND } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { runAudit } from '../audit.ts'
import { TOOLS } from '../catalog.ts'
import { runTool } from '../runTool.ts'

const CHANGES = TOOLS.find(tool => tool.check === 'changes') ?? expect.unreachable('the catalog has no changes check')

const testOf = (name: string, from: string) =>
	[
		"import { expect, it } from 'vitest'",
		`import { ${name} } from '${from}'`,
		`it('reads 1', () => { expect(${name}('1')).toBeTruthy() })`,
		`it('reads 2', () => { expect(${name}('2')).toBeTruthy() })`,
		'',
	].join('\n')
const READ_DIGIT = `readDigit = (text: string) => {
	const digit = Number(text)
	if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
		throw new Error(text + ' is not a digit')
	}
	return digit
}
`
const READ_LIST = "export const readDigitList = (text: string) => text.split(',').map(readDigit)\n"
const FILES = {
	'.fallowrc.json': '{ "entry": ["src/main.ts", "src/**/*.test.ts"] }',
	'package.json': '{ "name": "app", "type": "module", "devDependencies": { "vitest": "5.1.2" } }',
	'src/main.ts': "import { readDigitList } from './readDigitList.ts'\n\nconsole.log(readDigitList('1,2'))\n",
	'src/readDigit.ts': `export const ${READ_DIGIT}`,
	'src/readDigitList.ts': `import { readDigit } from './readDigit.ts'\n\n${READ_LIST}`,
	'src/__tests__/readDigit.test.ts': testOf('readDigit', '../readDigit.ts'),
	'src/__tests__/readDigitList.test.ts': testOf('readDigitList', '../readDigitList.ts'),
}

/** Joins the two files in a new one, which git takes for the first one renamed, and deletes the tests of that one. */
function joinFiles(root: string): void {
	for (const file of ['readDigit.ts', 'readDigitList.ts', '__tests__/readDigit.test.ts']) {
		rmSync(path.join(root, 'src', file))
	}
	writeFileSync(path.join(root, 'src/digits.ts'), `const ${READ_DIGIT}\n${READ_LIST}`)
	writeFileSync(path.join(root, 'src/main.ts'), FILES['src/main.ts'].replace('readDigitList.ts', 'digits.ts'))
	writeFileSync(path.join(root, 'src/__tests__/readDigitList.test.ts'), testOf('readDigitList', '../digits.ts'))
}

const REMOVED = { rule: 'fallow/weakened-tests', file: 'src/__tests__/readDigit.test.ts' }

it('finds removed tests before the change is committed, as it does after', () => {
	const { project, git, commit } = createRepository(BACKEND, FILES)
	git('switch', '-qc', 'feat/x')
	joinFiles(project.root)
	// fallow alone misses them. If this fails, archkit may no longer need the copy.
	expect(run(project.root, 'fallow', [...CHANGES.args, '--base', 'main'])).toMatchObject({ exitCode: 0 })
	const before = runTool(CHANGES, project)
	expect(before).toMatchObject({ status: 'failed', findings: [REMOVED] })
	commit()
	expect(runTool(CHANGES, project)).toEqual(before)
})

it('finds them in an app of a larger repository', () => {
	const inApp = Object.entries(FILES).map(([file, code]) => [`apps/api/${file}`, code])
	const { project } = createRepository(BACKEND, Object.fromEntries(inApp))
	const root = path.join(project.root, 'apps/api')
	joinFiles(root)
	const base = findBase(root)
	const commit = base.status === 'found' ? base.commit : expect.unreachable(base.reason)
	expect(runAudit(root, [...CHANGES.args, '--base', commit])).toMatchObject({
		exitCode: 1,
		output: expect.stringMatching(/^weakened-tests:src\/__tests__\/readDigit\.test\.ts:.*removed-tests/m),
	})
})

it('passes tests that only moved to a new file, also next to ones that are gone', () => {
	const { project } = createRepository(BACKEND, FILES)
	const { root } = project
	mkdirSync(path.join(root, 'src/list'))
	rmSync(path.join(root, 'src/__tests__/readDigitList.test.ts'))
	writeFileSync(path.join(root, 'src/list/readDigitList.test.ts'), testOf('readDigitList', '../readDigitList.ts'))
	expect(runTool(CHANGES, project)).toEqual({ status: 'passed', check: 'changes' })
	rmSync(path.join(root, 'src/__tests__/readDigit.test.ts'))
	expect(runTool(CHANGES, project)).toMatchObject({ status: 'failed', findings: [REMOVED] })
})

it('still reports what else is wrong with the change', () => {
	const { project, write } = createRepository(BACKEND, FILES)
	write('src/unused.ts', 'export const unused = 1\n')
	expect(runTool(CHANGES, project)).toMatchObject({
		status: 'failed',
		findings: [{ rule: 'fallow/unused-file', file: 'src/unused.ts' }],
	})
})

it('shows that fallow cannot read the config', () => {
	const { project, write } = createRepository(BACKEND, FILES)
	write('.fallowrc.json', '{ broken')
	expect(runTool(CHANGES, project)).toMatchObject({ status: 'failed', findings: [{ rule: 'changes/failed' }] })
})
