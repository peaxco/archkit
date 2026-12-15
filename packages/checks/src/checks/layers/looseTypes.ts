import { TypeFlags } from 'typescript/unstable/sync'

import type { Checker, Type } from '../../lib/types.ts'

const CONTAINERS = new Set(['Array', 'ReadonlyArray', 'Promise', 'PromiseLike'])
/** They hold nothing that has a wrong type inside. */
const PLAIN =
	TypeFlags.Unknown |
	TypeFlags.Void |
	TypeFlags.Undefined |
	TypeFlags.Null |
	TypeFlags.Never |
	TypeFlags.Boolean |
	TypeFlags.BooleanLiteral |
	TypeFlags.Number |
	TypeFlags.String

/** The wanted type itself, or a list, tuple or promise of it. What can't be resolved is any too, but then nothing compiles. */
export function isLoose(type: Type | undefined, wanted: TypeFlags, checker: Checker): boolean {
	if (type === undefined || type.isErrorType()) {
		return false
	}
	return (type.flags & wanted) !== 0 || partsOf(type, checker).some(part => isLoose(part, wanted, checker))
}

/** Whether something inside could have a type that nobody checked. */
export function isPlain(type: Type | undefined, checker: Checker): boolean {
	if (type === undefined) {
		return false
	}
	if ((type.flags & PLAIN) !== 0) {
		return true
	}
	if (type.isUnionType()) {
		return type.getTypes().every(part => isPlain(part, checker))
	}
	const parts = partsOf(type, checker)
	return parts.length > 0 && parts.every(part => isPlain(part, checker))
}

function partsOf(type: Type, checker: Checker): readonly Type[] {
	if (!type.isTypeReference()) {
		return []
	}
	const isContainer = checker.isTupleType(type) || CONTAINERS.has(type.getSymbol()?.name ?? '')
	return isContainer ? checker.getTypeArguments(type) : []
}
