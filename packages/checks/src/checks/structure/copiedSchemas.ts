import { parseFile } from '../../lib/ast.ts'
import { locate } from '../../lib/location.ts'
import { isTestFile } from '../../lib/project.ts'
import type { Finding } from '../../lib/findings.ts'

type Schema = { readonly name: string; readonly domain: string; readonly file: string; readonly line: number }

/**
 * A schema that two domains define under one name. The names are compared and not the code, because the copies that
 * matter most are the ones that already differ.
 */
export function checkCopiedSchemas(root: string, files: readonly string[]): Finding[] {
	const schemas = files.toSorted().flatMap(file => schemasIn(root, file))
	return [...Map.groupBy(schemas, ({ name }) => name).values()].flatMap(([first, ...others]) =>
		first === undefined
			? []
			: others.filter(({ domain }) => domain !== first.domain).map(one => copied(one, first)),
	)
}

/** What an index.ts passes on is defined elsewhere, so it is no copy. */
function schemasIn(root: string, file: string): Schema[] {
	const location = locate(file)
	if (
		location.kind !== 'domainFolder' ||
		location.folder !== 'schemas' ||
		isTestFile(file) ||
		!file.endsWith('.ts')
	) {
		return []
	}
	return parseFile(root, file)
		.exports.filter(({ kind, from }) => kind === 'value' && from === null)
		.map(({ name, line }) => ({ name, domain: location.domain, file, line }))
}

function copied({ name, file, line }: Schema, first: Schema): Finding {
	return {
		rule: 'structure/copied-schema',
		file,
		line,
		message: `${name} is defined in ${first.file} too, and nothing keeps the two the same.`,
		fix: "Keep it in the domain it describes, list it in that domain's schemas/index.ts, and import it from there. If the two mean different things, give one a name that says so.",
	}
}
