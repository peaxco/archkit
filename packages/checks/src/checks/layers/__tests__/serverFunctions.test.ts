import { expect, it } from 'vitest'

import { summary, WAKU } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const FILE = 'src/domains/draft/serverFunctions/save/index.ts'

const check = (file: string, code: string) => summary(layers(createTypedProject(WAKU, { [file]: code })))

it.each([
	`export async function save(input: User) { const user = userSchema.parse(input); return user }`,
	`export const save = async (input: unknown) => userSchema.safeParse(input)`,
	`export async function save(_before: unknown, form: FormData) { return userSchema.parse(Object.fromEntries(form)) }`,
	`export async function save(...all: unknown[]) { return userSchema.parse(all) }`,
	`export async function save(input: unknown = {}) { const user = userSchema.parse(input); return { input: user, b: table.input } }
declare const table: { input: string }`,
	`async function save(input: unknown) { return userSchema.parse(input) }\nexport { save }`,
	`function log(entry: string) { return entry }\nexport async function save() { return log('a') }`,
	`export type Answer = string`,
	`export type { Answer } from './answer.ts'`,
	`export const save = (async (input: unknown) => userSchema.parse(input)) satisfies unknown`,
	`export function save(input: string): Promise<User>\nexport async function save(input: unknown) { return userSchema.parse(input) }`,
	`export default async function save(input: unknown) { return userSchema.parse(input) }`,
	`export async function save(input: unknown) { return z.parse(userSchema, input) }`,
	`export async function save(form: FormData) { return userSchema.parse({ name: form.get('name'), all: form.getAll('all') }) }`,
	`export async function save(input: unknown) { return userSchema.parse(await write(userSchema.parse(input))) }`,
])('accepts arguments that go into a schema: %s', code => {
	expect(check(FILE, `'use server'\n${code}`)).toEqual(['passed'])
})

it.each([
	`export async function save(input: User) { return input.role }`,
	`export async function save({ role }: User) { return role }`,
	`export const save = async (id: string) => write(id)`,
	`export async function save(input: User) { write(input); return userSchema.parse(input) }`,
	`export async function save(id: string) { return { id } }`,
	`export async function save(...ids: string[]) { return ids[0] }`,
	`const save = async (id: string) => write(id); export { save }`,
	`export async function save(input: string) { const user: unknown = JSON.parse(input); return user }`,
	`export async function save(when: string) { return Date.parse(when) }`,
	`export async function save(id: string) { return userSchema.parse(await write(id)) }`,
	`export async function save(id: string) { return userSchema.parse({ id, user: new Map([[id, 1]]) }) }`,
	`export async function save(id: string) { return userSchema.parse(tag\`a \${id}\`) }`,
	`export async function save(ids: string[]) { return userSchema.parse(ids.map(write)) }`,
	`export async function save(ids: string[]) { return userSchema.parse(await Promise.all(ids.map(id => write(id)))) }`,
	`export default async (id: string) => write(id)`,
	`async function save(id: string) { return write(id) } export default save`,
])('refuses arguments that nothing checked: %s', code => {
	expect(check(FILE, `'use server'\n${code}`)).toEqual([`layers/unchecked-argument ${FILE}:2`])
})

it.each([
	`export const save = withLog(async (id: string) => write(id))`,
	`import { change } from './change.ts'; export { change }`,
	`export { change } from './change.ts'`,
	`export * from './change.ts'`,
	`import { change } from './change.ts'; export const save = change`,
	`import { change } from './change.ts'; export default change`,
	`export const { save } = table as { save: () => Promise<void> }`,
])('refuses a function that is written elsewhere: %s', code => {
	expect(check(FILE, `'use server'\n${code}`)).toEqual([`layers/unreadable-server-function ${FILE}:2`])
})

it('wants the directive in each server function', () => {
	expect(check(FILE, 'export const save = 1')).toEqual([`layers/server-function-directive ${FILE}:1`])
	expect(check(FILE, `export async function save() {\n\t'use server'\n}`)).toEqual([
		`layers/server-function-directive ${FILE}:1`,
	])
})

it('allows the directive nowhere else', () => {
	const inside = `export const Form = () => {\n\tconst send = async () => {\n\t\t'use server'\n\t}\n\treturn send\n}`
	const file = 'src/domains/draft/pages/DraftsPage/index.tsx'
	expect(check(file, inside)).toEqual([`layers/server-function-place ${file}:3`])
	const helper = 'src/domains/draft/serverFunctions/save/helper.ts'
	expect(check(helper, `'use server'\nexport const a = 1`)).toEqual([`layers/server-function-place ${helper}:1`])
})
