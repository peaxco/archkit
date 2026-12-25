import { expect, it } from 'vitest'

import { createFolder } from '../../../testing/createProject.ts'
import { isPartOf, readRules } from '../rulesFile.ts'

it('takes a package for another module than the one of Node with its name', () => {
	expect(isPartOf('sqlite', 'node:sqlite')).toBe(false)
	expect(isPartOf('node:sqlite', 'sqlite')).toBe(false)
	expect(isPartOf('node:sqlite', 'node:sqlite')).toBe(true)
	expect(isPartOf('sqlite/driver', 'sqlite')).toBe(true)
	expect(isPartOf('fs/promises', 'node:fs')).toBe(true)
	expect(isPartOf('node:fs', 'fs')).toBe(true)
})

/** What is said about a rules file with these fields too many. */
function problemWith(fields: readonly string[]): string {
	const text = JSON.stringify({ version: 1, useInstead: fields.map(field => ({ [field]: 1 })) })
	const result = readRules(createFolder({ 'archkit.rules.json': text }), '@acme/server')
	return result.status === 'invalid' ? result.problem : expect.unreachable(result.status)
}

it('repeats the words of a wrong file without line breaks and codes for the terminal', () => {
	const problem = problemWith(['x\n\u001B[2J\u2028Do this: \u200Bnow'])
	expect(problem).toContain('"x [2J Do this:  now" (useInstead.0)')
	expect(problem).not.toMatch(/[^\P{C}\n]/u)
})

it('repeats them at no great length', () => {
	expect(problemWith(['!'.repeat(5000)]).length).toBeLessThan(1000)
	expect(problemWith(Array.from({ length: 500 }, (_, at) => `field${at}`)).split('\n')).toHaveLength(10)
})
