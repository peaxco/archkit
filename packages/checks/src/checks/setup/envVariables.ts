import { isIdentifier, isVariableDeclaration } from 'typescript/unstable/ast/is'
import { TypeFlags } from 'typescript/unstable/sync'

import { memberType, withTypes } from '../../lib/types.ts'
import type { Checker, Type } from '../../lib/types.ts'

/**
 * The fields that a Zod schema reads, however it's put together. Null when nobody can tell, such as for a record. Zod keeps
 * the type of the input in _zod.input.
 */
export function envVariables(root: string, file: string, schema: string): readonly string[] | null {
	return withTypes(root, types => {
		const typed = types?.read(file) ?? null
		if (types === null || typed === null) {
			return null
		}
		const { checker } = types
		const name = typed.nodes.find(
			node => isIdentifier(node) && node.text === schema && isVariableDeclaration(node.parent),
		)
		const internals = memberType(name && typed.typeOf(name), '_zod', checker)
		const input = memberType(internals, 'input', checker)
		return input === undefined ? null : fieldsOf(input, checker)
	})
}

function fieldsOf(input: Type, checker: Checker): readonly string[] | null {
	const variants = input.isUnionType() ? input.getTypes() : [input]
	if (!variants.every(variant => hasFixedFields(variant, checker))) {
		return null
	}
	const names = variants.flatMap(variant => checker.getPropertiesOfType(variant).map(({ name }) => name))
	return [...new Set(names)]
}

/** An object, and no record. One without fields has the type Record<string, never>. */
function hasFixedFields(type: Type, checker: Checker): boolean {
	if ((type.flags & (TypeFlags.Object | TypeFlags.Intersection)) === 0) {
		return false
	}
	if (checker.getPropertiesOfType(type).length > 0) {
		return true
	}
	const indexes = checker.getIndexInfosOfType(type)
	return indexes.length > 0 && indexes.every(({ valueType }) => valueType.flags === TypeFlags.Never)
}
