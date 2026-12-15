import { describe, expect, it } from 'vitest'

import { BACKEND, FRONTEND } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const FILE = 'src/lib/a.ts'

/** The lines that are refused, and the part of the request that the advice names. */
const refused = (config: object, code: string) => {
	const result = layers(createTypedProject(config, { [FILE]: `${code}; export {}` }))
	if (result.status !== 'failed') {
		return []
	}
	return result.findings.map(({ rule, line, fix }) => {
		const part = /validate\("(\w+)"/.exec(fix)?.[1]
		return [rule, line, ...(part === undefined ? [] : [part])].join(' ')
	})
}

/** This is the rule, as code. What isn't here is left to a review. */
describe.each([
	{
		where: 'JSON',
		config: FRONTEND,
		safe: [
			`const user = userSchema.parse(JSON.parse(text))`,
			`const user: unknown = JSON.parse(text)`,
			`let user: unknown; user = JSON.parse(text)`,
			`const user = JSON.parse(text) as unknown`,
			`function read(text: string): unknown { try { return JSON.parse(text) } catch { return null } }`,
			`const read = async (text: string): Promise<unknown> => JSON.parse(text)`,
			`const read = (text: string | null): unknown => (text === null ? null : JSON.parse(text))`,
			`const user: unknown = text && JSON.parse(text)`,
			`const read = async (): Promise<unknown> => response.json()`,
			`const all = userSchema.parse([JSON.parse(text), { user: JSON.parse(text) }])`,
			`const user = userSchema.parse({ role: 'a', ...JSON.parse(text) })`,
			`const pretty = JSON.stringify(JSON.parse(text), null, 2)`,
			`const isJson = () => { try { JSON.parse(text); return true } catch { return false } }`,
			`const isOne = JSON.parse(text) === 1`,
			`const isSame = same(JSON.parse(text), 1)`,
			`const log = () => write(JSON.parse(text))`,
		],
		unsafe: [
			`const read = (text: string): User => JSON.parse(text)`,
			`const user = JSON.parse(text)`,
			`const read = (): unknown => { const a = JSON.parse(text); return a }`,
			`const read = (): unknown => { const user = (): User => { return JSON.parse(text) }; return user() }`,
			`const at = Date.parse(JSON.parse(text))`,
			`const read = (): User => { const { parse } = JSON; return parse(text) }`,
			`const first = () => { let data: unknown; data = text }; const read = () => { let data: User; data = JSON.parse(text); return data }`,
			`const read = async (): Promise<User> => response.json()`,
			`const both = { user: JSON.parse(text) }; save(both.user)`,
			`const read = (): User => JSON.parse(text) && { role: 'a' }`,
			`const user: User = yaml.parse(text)`,
		],
	},
	{
		where: 'a callback or a generic function',
		config: FRONTEND,
		safe: [
			`const read = (): Promise<unknown> => load(text).then(answer => answer.data)`,
			`const user = response.json().then(userSchema.parse)`,
			`const user = response.json().then((body: unknown) => userSchema.parse(body))`,
			`const both: unknown = await Promise.all([response.json(), response.json()])`,
			`const both = userSchema.parse(await Promise.all([response.json(), response.json()]))`,
			`const users: unknown = texts.map(one => JSON.parse(one))`,
			`const users: unknown = texts.map(JSON.parse)`,
			`const [user] = useState<unknown>(() => JSON.parse(text))`,
			`const attempt = <T>(work: () => T): T => work(); const user: unknown = attempt(() => JSON.parse(text))`,
			`const schema = zod.transform(one => JSON.parse(one)).pipe(userSchema)`,
		],
		unsafe: [
			`const read = (): Promise<User> => load(text).then(answer => answer.data)`,
			`const read = (): Promise<User> => response.json().then(body => body)`,
			`const read = (): Promise<User> => load(text).then(answer => { return answer.data })`,
			`const read = (events: MessageEvent[]): User[] => events.map(event => event.data)`,
			`const read = (event: MessageEvent): Promise<User> => Promise.resolve(event.data)`,
			`const users: User[] = texts.map(one => yaml.parse(one))`,
			`const users: User[] = texts.map(one => JSON.parse(one))`,
			`const users = texts.map(JSON.parse)`,
			`const user: User = Reflect.apply(JSON.parse, JSON, [text])`,
			`const [one, two] = await Promise.all([response.json(), text])`,
			`const [user] = useState(() => JSON.parse(text))`,
			`const [state] = useState({ user: JSON.parse(text) })`,
			`const attempt = <T>(work: () => T): T => work(); const user: User = attempt(() => JSON.parse(text))`,
			`const schema = zod.transform(one => JSON.parse(one))`,
		],
	},
	{
		where: 'a message or an answer',
		config: FRONTEND,
		safe: [
			`const isText = (event: MessageEvent) => typeof event.data === 'string'`,
			`const user = (event: MessageEvent) => userSchema.parse(JSON.parse(event.data))`,
			`const user = (event: MessageEvent) => userSchema.parse(event.data)`,
			`const read = ({ data }: MessageEvent<unknown>) => userSchema.parse(data)`,
			`const read = async (): Promise<unknown> => { const { data } = await load<unknown>(text); return data }`,
			`const state: unknown = history.state`,
			`const read = (form: { data: string }): string => form.data`,
			`const clear = (event: { data: any }) => { event.data = null }`,
		],
		unsafe: [
			`socket.onmessage = event => save(event.data)`,
			`socket.onmessage = (event: MessageEvent<User>) => save(event.data)`,
			`const read = ({ data }: MessageEvent): User => data`,
			`const read = ({ data }: MessageEvent<User>): User => data`,
			`const read = (event: MessageEvent): User => { const { data: user } = event; return user }`,
			`const read = (): User => history.state`,
			`const read = async (): Promise<User> => (await load<User>(text)).data`,
			`const read = async (): Promise<User> => { const { data } = await load<User>(text); return data }`,
			`const read = <T>(): Promise<T> => load<T>(text).then(answer => answer.data)`,
		],
	},
	{
		where: 'any without data in it',
		config: FRONTEND,
		safe: [
			`const rows = Array(3).fill(null).map((_, index) => index)`,
			`const indexes = [...Array(3).keys()]`,
			`const size = new Array(3).fill(0).length`,
			`const count = (fields: object) => Object.values(fields).length`,
			`const code = (error: Error) => Reflect.get(error, 'code') === 'A'`,
			`const tab = new URLSearchParams(location.search).get('tab')`,
		],
		unsafe: [],
	},
	{
		where: 'a body on Cloudflare Workers, whose json() has whatever type is asked for',
		config: BACKEND,
		safe: [
			`const user = userSchema.parse(await workerResponse.json())`,
			`const body = await workerResponse.json()`,
			`const body: unknown = await workerResponse.json()`,
			`const [a, b] = await Promise.all([workerResponse.json(), workerResponse.json()])`,
			`const read = async (): Promise<unknown> => workerResponse.json()`,
		],
		unsafe: [
			`const read = async (): Promise<User> => workerResponse.json()`,
			`const read = async (): Promise<User> => { return await workerResponse.json() }`,
			`const user: User = await workerResponse.json()`,
			`const user = await workerResponse.json<User>()`,
			`const { role } = await workerResponse.json<User>()`,
			`save(await workerResponse.json())`,
		],
	},
	{
		where: 'a request',
		config: BACKEND,
		safe: [
			`const { id } = c.req.valid('query')`,
			`const user = userSchema.parse(c.req.param('id'))`,
			`const user = userSchema.parse({ id: c.req.param('id'), role: 'a' })`,
			`const user = userSchema.parse(JSON.parse(c.req.query('filter') ?? ''))`,
			`const user = userSchema.parse(Object.fromEntries(new URL(c.req.url).searchParams))`,
			`const body: unknown = await c.req.parseBody()`,
			`const isUpgrade = c.req.header('Upgrade') === 'websocket'`,
			`const level = c.req.header('X-Debug') ? 1 : 0`,
			`const isDebug = Boolean(c.req.header('X-Debug'))`,
			`const answer = c.req.header('X-Debug') && { role: 'a' }`,
			`if (!c.req.header('X-Debug')) save({ role: 'a' })`,
			`const url = new URL(text); url.searchParams.set('page', '1')`,
			`const old = cache.get('page')`,
			`const wait = response.headers.get('Retry-After')`,
		],
		unsafe: [
			[`const id = c.req.param('id')`, 'param'],
			[`const page = Number(c.req.query('page'))`, 'query'],
			[`const page = +c.req.param('page')`, 'param'],
			[`const file = \`/files/\${c.req.query('name')}\``, 'query'],
			[`const file = '/files/' + c.req.query('name')`, 'query'],
			[`const page: string | undefined = c.req['query']('page')`, 'query'],
			[`const tenant = c.req.header('X-Tenant')`, 'header'],
			[`const tenant = c.req.raw.headers.get('X-Tenant')`, 'header'],
			[`const theme = getCookie(c, 'theme')`, 'cookie'],
			[`const body = await c.req.parseBody()`, 'form'],
			[`const form = await c.req.formData(); const name = form.get('name')`, 'form'],
			[`const page = new URL(c.req.url).searchParams.get('page')`, 'query'],
			[`const all = [...new URL(c.req.url).searchParams.entries()]`, 'query'],
			[`const all = Object.fromEntries(new URL(c.req.url).searchParams)`, 'query'],
		],
	},
])('data from $where', ({ config, safe, unsafe }) => {
	it.each(safe)('is safe: %s', code => {
		expect(refused(config, code)).toEqual([])
	})

	const cases = unsafe.map(one =>
		typeof one === 'string' ? { code: one, part: '' } : { code: one[0] ?? '', part: one[1] ?? '' },
	)
	it.each(cases)('is refused: $code', ({ code, part }) => {
		expect(refused(config, code)).toEqual([`layers/unchecked-value 1 ${part}`.trim()])
	})
})

it('counts lines right after letters that take more than one byte', () => {
	const code = `const title = '…🙂é'\n\nexport const user: User = JSON.parse(title)`
	expect(refused(FRONTEND, code)).toEqual(['layers/unchecked-value 3'])
})
