import { expect, it } from 'vitest'

import { BACKEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const CONSTANTS = 'src/domains/market/constants.ts'
const MARKETS = `export const MARKETS = {
	eth: { pool: '0x1', gateway: '0x2' },
	base: { pool: '0x3', gateway: '0x4' },
} as const satisfies object`
const READS = `import { MARKETS } from '@/domains/market/constants.ts'\n`

const check = (code: string, files: Record<string, string> = {}) =>
	summary(
		layers(
			createTypedProject(BACKEND, {
				[CONSTANTS]: MARKETS,
				'src/domains/market/__tests__/markets.test.ts': 'expect(market.gateway).toBe(1)',
				'src/domains/market/utils/pool.tsx': `${READS}${code}`,
				...files,
			}),
		),
	).filter(line => line.startsWith('layers/only-tests-read') || line === 'passed')

const FOUND = [`layers/only-tests-read-it ${CONSTANTS}:2`]

it.each([
	'export const pool = MARKETS.eth.pool',
	'export const poolOf = (name: "eth" | "base") => MARKETS[name].pool',
	'export const pools = Object.values(MARKETS).map(({ pool }) => pool)',
])('reports a field that tests read and code does not: %s', code => {
	expect(check(code)).toEqual(code.includes('Object.values') ? ['passed'] : FOUND)
})

it('reports it in a list that code goes through', () => {
	const list = { [CONSTANTS]: "export const MARKETS = [\n\t{ pool: '0x1', gateway: '0x2' },\n]" }
	expect(check('export const pools = MARKETS.map(({ pool }) => pool)', list)).toEqual(FOUND)
})

it.each([
	['reads it', 'export const gateway = MARKETS.eth.gateway'],
	['takes it apart', 'export const gatewayOf = ({ gateway }: { gateway: string }) => gateway'],
	['reads it as a text', "export const gateway = MARKETS.eth['gateway']"],
	['hands on the whole constant', 'export const sent = JSON.stringify(MARKETS)'],
	['hands on one entry', 'export const sent = JSON.stringify(MARKETS.eth)'],
	['hands on an entry it looks up', 'export const marketOf = (name: "eth") => MARKETS[name]'],
	['copies an entry', 'export const copy = { ...MARKETS.eth }'],
	['shows it as an element', 'export const shown = () => <MARKETS.gateway />'],
])('accepts a field when code %s', (_name, code) => {
	expect(check(code)).toEqual(['passed'])
})

it('accepts a field nobody reads, which is for people to judge, and one that a script reads', () => {
	const code = 'export const pool = MARKETS.eth.pool'
	expect(check(code, { 'src/domains/market/__tests__/markets.test.ts': '' })).toEqual(['passed'])
	expect(check(code, { 'scripts/print.ts': 'console.log(market.gateway)' })).toEqual(['passed'])
})

it('follows a constant that is given another name on its way', () => {
	const files = {
		'src/domains/market/utils/index.ts': "export { MARKETS as ALL } from '../constants.ts'",
		'src/app/send.ts':
			"import { ALL as all } from '@/domains/market/utils/index.ts'\nexport const sent = send(all)",
	}
	expect(check('', files)).toEqual(['passed'])
})

it('counts what generated code reads', () => {
	const read = `${READS}export const gateway = MARKETS.eth.gateway`
	expect(check('', { 'src/generated/a.ts': read })).toEqual(['passed'])
})
