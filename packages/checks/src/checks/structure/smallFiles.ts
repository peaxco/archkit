import { parseFile, withoutType } from '../../lib/ast.ts'
import { CONSTANTS_FILE, locate } from '../../lib/location.ts'
import { isTestFile } from '../../lib/project.ts'
import type { Node, ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

/** A file that gives one thing in fewer lines than this is not a topic of its own. */
const SMALL = 30
/** This many small files together are shorter than the one file of 300 lines that a topic may have. */
const MANY_FILES = 6
/** Two small files of types can be two topics. From here on they are one type per file. */
const MANY_TYPES = 3
const MANY_CONSTANTS = 3

const ERRORS_FILE = 'errors.ts'

/** Folders of a domain whose files are about a topic each. constants/ and types/ have rules of their own below. */
const BY_TOPIC = ['api', 'hooks', 'models', 'schemas', 'state', 'utils']

/**
 * One constant or one type per file scatters a topic over a folder. Whether a split follows the business is for a
 * reviewer, but a folder of tiny files is not one.
 */
export function checkSmallFiles(root: string, files: readonly string[]): Finding[] {
	const domains = Map.groupBy(
		files.filter(file => !isTestFile(file)),
		file => {
			const location = locate(file)
			return location.kind === 'outside' ? '' : `src/domains/${location.domain}`
		},
	)
	domains.delete('')
	return [
		...[...domains].flatMap(([domain, inside]) => [
			...checkConstants(root, domain, inside),
			...checkTypeFiles(root, domain, inside),
			...BY_TOPIC.flatMap(folder => checkTopics(root, `${domain}/${folder}`, inside)),
		]),
		...checkTestingConstants(root, files),
	]
}

function checkTopics(root: string, folder: string, files: readonly string[]): Finding[] {
	const all = files.filter(file => file.startsWith(`${folder}/`) && isCode(file) && !file.endsWith('/index.ts'))
	const small = all.filter(file => isSmall(parseFile(root, file)))
	if (small.length < MANY_FILES) {
		return []
	}
	return [
		{
			rule: 'structure/many-small-files',
			file: folder,
			line: 1,
			message: `${small.length} of ${all.length} files hold one small thing each, so a topic is spread over the folder.`,
			fix: 'Put what changes together into one file, named after its topic, such as utils/price.ts with everything about prices.',
		},
	]
}

/** src/testing has no topics to keep apart: what its constants have in common is that tests use them. */
function checkTestingConstants(root: string, files: readonly string[]): Finding[] {
	const single = files
		.filter(file => /^src\/testing\/[^/]+\.ts$/.test(file))
		.map(file => parseFile(root, file))
		.filter(parsed => isSmall(parsed) && holdsConstant(parsed))
		.map(({ file }) => file.slice('src/testing/'.length))
	if (single.length < MANY_CONSTANTS) {
		return []
	}
	return [
		{
			rule: 'structure/small-constants-file',
			file: 'src/testing',
			line: 1,
			message: `${single.length} files hold one small constant each: ${single.join(', ')}.`,
			fix: 'Move them to src/testing/constants.ts.',
		},
	]
}

function holdsConstant({ program }: ParsedFile): boolean {
	return program.body.some(
		node =>
			node.type === 'ExportNamedDeclaration' &&
			node.declaration?.type === 'VariableDeclaration' &&
			node.declaration.declarations.every(({ init }) => init !== null && isPlain(init)),
	)
}

/** A function, and what a call or new makes, such as a fake server, do something as soon as they are imported. */
function isPlain(value: Node): boolean {
	const node = withoutType(value)
	return node.type === 'MemberExpression' ? isPlain(node.object) : !MADE.has(node.type)
}

const MADE: ReadonlySet<string> = new Set([
	'ArrowFunctionExpression',
	'AwaitExpression',
	'CallExpression',
	'ClassExpression',
	'FunctionExpression',
	'NewExpression',
])

function checkConstants(root: string, domain: string, files: readonly string[]): Finding[] {
	const single = `${domain}/${CONSTANTS_FILE}`
	const folder = files.filter(file => file.startsWith(`${domain}/constants/`))
	const [first] = folder
	if (first === undefined) {
		return []
	}
	if (files.includes(single)) {
		return [
			{
				rule: 'structure/constants-place',
				file: single,
				line: 1,
				message: `${domain} has both constants.ts and constants/.`,
				fix: 'Keep one: constants.ts, or constants/index.ts once errors or a topic need a file of their own.',
			},
		]
	}
	if (folder.length === 1) {
		return [
			{
				rule: 'structure/constants-place',
				file: first,
				line: 1,
				message: `${domain}/constants holds one file.`,
				fix: `Move it to ${single}.`,
			},
		]
	}
	return folder.filter(isCode).flatMap(file => checkConstantsFile(parseFile(root, file), domain))
}

function checkConstantsFile(parsed: ParsedFile, domain: string): Finding[] {
	const { file } = parsed
	const name = file.slice(`${domain}/constants/`.length)
	if (name === ERRORS_FILE) {
		return []
	}
	const errors = /\bdefineErrors\(/.exec(parsed.source)
	if (errors !== null) {
		return [
			{
				rule: 'structure/errors-file',
				file,
				line: parsed.lineAt(errors.index),
				message: "A domain's errors are in one place, and this is another.",
				fix: `Move them to ${domain}/constants/${ERRORS_FILE}.`,
			},
		]
	}
	if (name === 'index.ts' || !isSmall(parsed)) {
		return []
	}
	return [
		{
			rule: 'structure/small-constants-file',
			file,
			line: 1,
			message: `${name} holds one small constant.`,
			fix: `Move it to ${domain}/constants/index.ts, or to the file of the topic it belongs to.`,
		},
	]
}

function checkTypeFiles(root: string, domain: string, files: readonly string[]): Finding[] {
	const small = files
		.filter(file => file.startsWith(`${domain}/types/`) && isCode(file) && !file.endsWith('/index.ts'))
		.filter(file => isSmall(parseFile(root, file)))
	if (small.length < MANY_TYPES) {
		return []
	}
	const names = small.map(file => file.slice(`${domain}/types/`.length)).join(', ')
	return [
		{
			rule: 'structure/small-type-files',
			file: `${domain}/types`,
			line: 1,
			message: `${small.length} files hold one small type each: ${names}.`,
			fix: 'Put the types of one topic into one file, and look for two that say the same.',
		},
	]
}

function isCode(file: string): boolean {
	return /\.tsx?$/.test(file) && !file.endsWith('.d.ts')
}

function isSmall({ exports, source }: ParsedFile): boolean {
	return exports.length === 1 && source.trimEnd().split('\n').length < SMALL
}
