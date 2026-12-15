import type { Symbol as TypeSymbol } from 'typescript/unstable/sync'
import { SignatureKind, SymbolFlags, TypeFlags } from 'typescript/unstable/sync'

import type { Finding } from '../../lib/findings.ts'
import { locate } from '../../lib/location.ts'
import type { Checker, Type, TypedFile } from '../../lib/types.ts'

const ACTOR_FILE = 'src/types/actor.ts'

/** Folders of the domain itself. The first three need no permission, and each file in actions/ is checked by itself. */
const CHECKED_ELSEWHERE = ['constants', 'schemas', 'utils', 'actions']

/** A type can contain itself, even with a new type at each step. What lies deeper than this is refused. */
const MAX_DEPTH = 5

type Read = (file: string) => TypedFile | null

/**
 * Whatever actions/ exports and somebody can call takes an Actor first, however it's written. That goes for a query from
 * models/ too: passed on as it is, nobody would decide who may use it.
 */
export function watchActions(checker: Checker, read: Read): (typed: TypedFile) => Finding[] {
	const actor = actorType(checker, read)
	return typed => {
		const location = locate(typed.file)
		if (location.kind !== 'domainFolder' || location.folder !== 'actions') return []
		return exportsOf(typed).flatMap(exported => {
			const value = (exported.flags & SymbolFlags.Alias) === 0 ? exported : checker.getAliasedSymbol(exported)
			if ((value.flags & SymbolFlags.Value) === 0 || isCheckedElsewhere(value, location.domain, typed.file))
				return []
			return takesActor(checker.getTypeOfSymbol(value), actor, checker)
				? []
				: [missingActor(exported.name, typed.file, lineOf(exported, typed))]
		})
	}
}

function actorType(checker: Checker, read: Read): Type | undefined {
	const file = read(ACTOR_FILE)
	const symbol = file && exportsOf(file).find(({ name }) => name === 'Actor')
	return symbol ? checker.getDeclaredTypeOfSymbol(symbol) : undefined
}

function exportsOf({ checker, nodes: [source] }: TypedFile): readonly TypeSymbol[] {
	const file = source && checker.getSymbolAtLocation(source)
	return file ? checker.getExportsOfModule(file) : []
}

/** The compiler writes paths in lower case where the disk makes no difference. */
function isCheckedElsewhere(value: TypeSymbol, domain: string, file: string): boolean {
	const folders = CHECKED_ELSEWHERE.map(folder => `/src/domains/${domain}/${folder}/`.toLowerCase())
	return value.declarations.some(declaration => {
		const place = declaration.path.toLowerCase()
		return !place.endsWith(`/${file}`.toLowerCase()) && folders.some(folder => place.includes(folder))
	})
}

/** A function or class by its first parameter, an object by everything in it. Text, numbers and lists can't be called. */
function takesActor(
	type: Type | undefined,
	actor: Type | undefined,
	checker: Checker,
	around: readonly number[] = [],
): boolean {
	if (type === undefined || fitsAnything(type) || around.length > MAX_DEPTH) return false
	if (around.includes(type.id)) return true
	const takes = (one: Type | undefined) => takesActor(one, actor, checker, [...around, type.id])
	if (type.isUnionType()) return type.getTypes().every(takes)
	const signatures = [SignatureKind.Call, SignatureKind.Construct].flatMap(kind =>
		checker.getSignaturesOfType(type, kind),
	)
	if (signatures.length > 0) {
		return signatures.every(signature => isActor(checker.getParameterType(signature, 0), actor, checker))
	}
	if ((type.flags & TypeFlags.Object) === 0 || checker.isArrayLikeType(type)) return true
	return checker.getPropertiesOfType(type).every(one => takes(checker.getTypeOfSymbol(one)))
}

/** Some actors are enough, such as only the system. */
function isActor(type: Type | undefined, actor: Type | undefined, checker: Checker): boolean {
	if (type === undefined || actor === undefined || fitsAnything(type)) return false
	return checker.isTypeAssignableTo(type, actor)
}

/** any and unknown say nothing about what is really there, and never fits every type. */
function fitsAnything(type: Type): boolean {
	return (type.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)) !== 0
}

function lineOf({ declarations }: TypeSymbol, typed: TypedFile): number {
	const own = declarations.find(({ path }) => path.toLowerCase().endsWith(`/${typed.file}`.toLowerCase()))
	const node = own?.resolve()
	return node === undefined ? 1 : typed.lineOf(node)
}

function missingActor(name: string, file: string, line: number): Finding {
	return {
		rule: 'layers/action-without-actor',
		file,
		line,
		message: `${name} doesn't take an Actor first, so nothing decides who may call it.`,
		fix: `Export a function whose first parameter is an Actor from ${ACTOR_FILE}, and check permission before anything else. Values that aren't actions belong in constants/.`,
	}
}
