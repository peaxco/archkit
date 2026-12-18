import { expect, it } from 'vitest'

import { createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const TEXT = 'The key is missing, or the service does not know it.'

/** None of these look like class names by themselves. */
const CLASSES = 'relative flex grow truncate rounded border shadow'

const check = (...codes: readonly string[]) =>
	structure(createProject(FRONTEND, Object.fromEntries(codes.map((code, index) => [`src/app/f${index}.tsx`, code]))))

/** Three files with the same code, which is repeated code as well. */
const of = (code: string) => summary(check(code, code, code)).filter(one => one.startsWith('structure/repeated-text'))

it('reports a sentence in three files once, and names another one', () => {
	const result = check(`const a = '${TEXT}'`, `const b = { c: "${TEXT}" }`, `\nconst d = e(\`${TEXT}\`)`)
	expect(summary(result)).toEqual(['structure/repeated-text src/app/f0.tsx:1'])
	expect(result).toMatchObject({ findings: [{ message: expect.stringContaining('src/app/f1.tsx and 1 more') }] })
})

it('accepts it in two files, also when one has it twice', () => {
	expect(summary(check(`const a = ['${TEXT}', '${TEXT}']`, `const b = '${TEXT}'`))).toEqual(['passed'])
})

it.each([
	['a short text', "const a = 'The user was not found.'"],
	['an address', `const a = '0x${'a1'.repeat(20)}'`],
	['class names', 'const a = <p className="flex items-center justify-between gap-2 rounded" />'],
	['class names in another attribute', `const a = <Card wrapperClassName="${CLASSES}" />`],
	['class names in a field', `const a = { classNames: '${CLASSES}' }`],
	['class names in a constant', "const ROW = 'flex items-center justify-between gap-2 rounded-lg hover:underline'"],
	['class names for a function', `const a = cva('${CLASSES}')`],
	['the path of an icon', 'const a = <path d="M12 3 L24 3 L24 18 L12 18 L12 3 M6 6 L6 12 L9 12" />'],
	['a comment', `// ${TEXT}`],
])('accepts %s', (_name, code) => {
	expect(of(code)).toEqual([])
})

it('reads the texts inside an element that has class names', () => {
	expect(of(`const a = <p className="flex">{'${TEXT}'}</p>`)).toEqual(['structure/repeated-text src/app/f0.tsx:1'])
})

it('takes words with a hyphen for a sentence', () => {
	const code = "const a = 'The sign-in code is out-of-date, so ask for a new one.'"
	expect(of(code)).toEqual(['structure/repeated-text src/app/f0.tsx:1'])
})

it('reads a long line of hyphens at once', () => {
	expect(of(`const a = 'The report of this month a${'-'.repeat(200)}!'`)).toEqual([
		'structure/repeated-text src/app/f0.tsx:1',
	])
})

it('leaves tests and their helpers alone', () => {
	const code = `const a = '${TEXT}'`
	const files = { 'src/app/a.ts': code, 'src/app/b.ts': code, 'src/app/__tests__/a.test.ts': code }
	expect(summary(structure(createProject(FRONTEND, { ...files, 'src/testing/a.ts': code })))).toEqual(['passed'])
})
