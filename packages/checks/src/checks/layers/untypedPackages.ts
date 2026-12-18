import { isImportDeclaration, isImportSpecifier, isStringLiteral } from 'typescript/unstable/ast/is'
import { SymbolFlags } from 'typescript/unstable/sync'
import type { Symbol as TypeSymbol } from 'typescript/unstable/sync'

import type { Finding } from '../../lib/findings.ts'
import type { Checker, TypedFile } from '../../lib/types.ts'

/**
 * Packages whose type files can't find each other. The compiler says so only inside the package, where skipLibCheck hides
 * it, and what the package gives is then any without a word. Each package is reported once, where it is first imported.
 */
export function watchPackages(checker: Checker): (typed: TypedFile) => Finding[] {
	const reported = new Set<string>()
	return ({ file, nodes, typeOf, lineOf }) =>
		nodes.filter(isImportSpecifier).flatMap(specifier => {
			const from = specifier.parent.parent.parent
			if (!isImportDeclaration(from) || !isStringLiteral(from.moduleSpecifier)) {
				return []
			}
			const name = from.moduleSpecifier.text
			if (reported.has(name) || /^(?:\.|@\/)/.test(name) || typeOf(specifier.name)?.isErrorType() !== true) {
				return []
			}
			const wanted = (specifier.propertyName ?? specifier.name).text
			if (!leadsNowhere(checker, checker.getSymbolAtLocation(from.moduleSpecifier), wanted)) {
				return []
			}
			reported.add(name)
			return [
				{
					rule: 'layers/untyped-package',
					file,
					line: lineOf(specifier),
					message: `The type files of ${name} can't find each other, so what it exports is any and nothing checks how it is used.`,
					fix: 'Have the package fixed: its .d.ts files have to import each other with a file extension. Until then, set "module": "ESNext" and "moduleResolution": "Bundler" in tsconfig.json if a bundler builds this app, or declare the module in src/types. Don\'t copy its types by hand beside the code: nothing compares them.',
				},
			]
		})
}

/**
 * The package names it, but the file it should come from isn't found. A name the package doesn't have is a plain mistake,
 * and the type check reports it. A namespace, such as z of zod, has no type of its own.
 */
function leadsNowhere(checker: Checker, module: TypeSymbol | undefined, wanted: string): boolean {
	const given = module && checker.getMemberInModuleExports(module, wanted)
	return (
		given !== undefined &&
		(given.flags & SymbolFlags.Alias) !== 0 &&
		checker.isUnknownSymbol(checker.getAliasedSymbol(given))
	)
}
