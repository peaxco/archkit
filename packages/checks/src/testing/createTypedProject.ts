import path from 'node:path'

import type { Project } from '../lib/project.ts'
import { createProject } from './createProject.ts'

const NODE_TYPES = path.resolve(import.meta.dirname, '../../../../node_modules/@types')

export const TSCONFIG = JSON.stringify({
	compilerOptions: {
		...{ lib: ['ES2024', 'DOM'], module: 'ESNext', moduleResolution: 'Bundler', noEmit: true, strict: true },
		...{ types: ['node'], typeRoots: [NODE_TYPES], allowImportingTsExtensions: true },
	},
	include: ['src', 'names.d.ts'],
})

/** Just enough of the real packages for the rules that ask for types, and some names that the tests use. */
const STAND_INS = {
	'package.json': '{"imports":{"#src/*":"./src/*"}}',
	'tsconfig.json': TSCONFIG,
	'node_modules/drizzle-orm/package.json': '{"name":"drizzle-orm","types":"./pg-core/db.d.ts"}',
	'node_modules/drizzle-orm/pg-core/db.d.ts': `export declare class PgDatabase {
		execute(query: string): Promise<unknown>
		select(): Promise<unknown>
		insert(table: object): Promise<unknown>
		update(table: object): Promise<unknown>
		delete(table: object): Promise<unknown>
		readonly query: { readonly userTable: { findMany(): Promise<unknown> } }
		transaction<T>(work: (tx: PgDatabase) => T): T
	}`,
	'node_modules/hono/package.json': '{"name":"hono","types":"./dist/types/request.d.ts"}',
	'node_modules/hono/dist/types/request.d.ts': `export declare class HonoRequest {
		query(name: string): string | undefined
		param(name: string): string
		header(name: string): string | undefined
		parseBody(): Promise<Record<string, string>>
		formData(): Promise<FormData>
		readonly raw: Request
		readonly url: string
		valid(part: 'query'): { readonly id: string }
	}`,
	'node_modules/hono/dist/helper/cookie/index.d.ts': `
		interface GetCookie { (c: object, name: string): string | undefined }
		export declare const getCookie: GetCookie
	`,
	'node_modules/postgres/package.json': '{"name":"postgres","types":"./index.d.ts"}',
	'node_modules/postgres/index.d.ts': `export interface Sql {
		(parts: TemplateStringsArray): Promise<unknown>
		unsafe(query: string): Promise<unknown>
		begin<T>(work: (sql: Sql) => T): T
		end(): Promise<void>
	}
	export declare function postgres(url: string): Sql`,
	'node_modules/axios/package.json': '{"name":"axios","types":"./index.d.ts"}',
	'node_modules/axios/index.d.ts': `export interface AxiosResponse<T = any> { data: T }
		export declare function get<T = any>(url: string): Promise<AxiosResponse<T>>`,
	'node_modules/yaml/package.json': '{"name":"yaml","types":"./index.d.ts"}',
	'node_modules/yaml/index.d.ts': 'export declare function parse(text: string): any',
	'node_modules/vite/client.d.ts': `
		interface ImportMetaEnv { readonly VITE_FOO: string }
		interface ImportMeta { readonly env: ImportMetaEnv }
	`,
	'src/types/actor.ts': `export type Actor =
		| { readonly kind: 'user'; readonly userId: string }
		| { readonly kind: 'system'; readonly job: string }`,
	'names.d.ts': `/// <reference path="./node_modules/vite/client.d.ts" />
		type Db = import('drizzle-orm').PgDatabase
		type Services = { readonly db: Db }
		type Actor = import('./src/types/actor').Actor
		type User = { readonly role: string }
		type Schema = { parse(value: unknown): User; safeParse(value: unknown): User }
		declare const services: Services
		declare const db: Db
		declare const tx: Db
		declare const c: { get(name: 'services'): Services; readonly req: import('hono').HonoRequest }
		declare const getCookie: typeof import('./node_modules/hono/dist/helper/cookie/index').getCookie
		declare const raw: import('postgres').Sql
		declare const postgres: typeof import('postgres').postgres
		declare const yaml: typeof import('yaml')
		declare const load: typeof import('axios').get
		declare const socket: WebSocket
		type ZodSchema<T> = { transform<Out>(work: (value: T) => Out): ZodSchema<Out>; pipe(next: Schema): Schema }
		declare const zod: ZodSchema<string>
		declare function useState<T>(first: T | (() => T)): [T, (next: T) => void]
		declare function same<T>(one: T, other: T): boolean
		declare function write<T>(value: T): void
		declare const table: object
		declare const text: string
		declare const texts: string[]
		declare const key: string
		declare const userSchema: Schema
		declare const response: Response
		declare const workerResponse: { json<T>(): Promise<T> }
		declare const cache: Map<string, string> & { fetch(url: string): string }
		declare function save(value: User | Db): void
		declare function pass(call: (url: string) => Promise<Response>): void
		declare function start(options: { readonly fetch: (url: string) => Promise<Response> }): void
		declare const mine: typeof fetch | null
	`,
}

export function createTypedProject(config: object, files: Readonly<Record<string, string>>): Project {
	return createProject(config, { ...STAND_INS, ...files })
}
