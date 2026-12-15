import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { SKIPPED_NAMES } from '../checks/structure/hiddenCode.ts'
import type { Project } from '../lib/project.ts'
import { run } from '../lib/run.ts'
import { forTerminal, runGenerator } from '../lib/runGenerator.ts'
import { planFiles, writeFiles } from './templates.ts'

type NewDomainResult =
	| { readonly status: 'created'; readonly files: readonly string[]; readonly warnings: readonly string[] }
	| { readonly status: 'refused'; readonly reason: string }

const MARKER = 'archkit new-domain adds'

export function newDomain({ root, config }: Project, domain: string): NewDomainResult {
	const { kind } = config
	if (kind !== 'backend' && kind !== 'frontend') return refused('Run this inside a backend or frontend app.')
	const target = path.join(root, 'src/domains', domain)
	const problem = problemWithName(domain, target)
	if (problem !== null) return refused(problem)

	const Domain = `${domain.slice(0, 1).toUpperCase()}${domain.slice(1)}`
	const snake = domain.replaceAll(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)
	const plan = planFiles([`domain-${kind}`], {
		__domain_snake__: snake,
		__domain__: domain,
		__Domain__: Domain,
		__DOMAIN__: snake.toUpperCase(),
	})
	const files = writeFiles(target, plan)
	const isConnected = kind === 'backend' ? connectRoutes(root, domain) : connectFeature(root, domain, Domain)
	const warnings = looksPlural(domain) ? ['Domain names are singular, such as "user" and not "users".'] : []
	if (!isConnected) warnings.push('Connect it to the app yourself: the marker line in src/app is gone.')
	for (const { command } of config.generators) {
		if (runGenerator(root, command).status === 'failed')
			warnings.push(`"${forTerminal(command)}" failed. Run it yourself.`)
	}
	run(root, 'biome', ['check', '--write', 'src'])
	return { status: 'created', files: files.map(file => `src/domains/${domain}/${file}`), warnings }
}

function problemWithName(domain: string, target: string): string | null {
	if (!/^[a-z][a-zA-Z0-9]*$/.test(domain)) return 'Use a camelCase singular name, such as "user".'
	if (SKIPPED_NAMES.has(domain) || domain === 'generated')
		return `Tools skip every folder called "${domain}". Choose a more exact name.`
	return existsSync(target) ? `src/domains/${domain} already exists.` : null
}

/** A guess, so it only warns: "news" is fine. */
function looksPlural(domain: string): boolean {
	return /[^siu]s$/.test(domain)
}

function connectRoutes(root: string, domain: string): boolean {
	return edit(root, 'src/app/mountRoutes.ts', code =>
		insert(code.replace('_app:', 'app:'), {
			importLine: `import { ${domain}Routes } from '#src/domains/${domain}/routes/index.ts'`,
			line: `	app.route('/${domain}', ${domain}Routes)`,
		}),
	)
}

function connectFeature(root: string, domain: string, Domain: string): boolean {
	return edit(root, 'src/app/App.tsx', code =>
		insert(code, {
			importLine: `import { ${Domain}Overview } from '#src/domains/${domain}/features/index.ts'`,
			line: `			<${Domain}Overview id="b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11" />`,
		}),
	)
}

function insert(
	code: string,
	{ importLine, line }: { readonly importLine: string; readonly line: string },
): string | null {
	const lines = code.split('\n')
	const marker = lines.findIndex(text => text.includes(MARKER))
	if (marker === -1) return null
	return [importLine, ...lines.slice(0, marker), line, ...lines.slice(marker)].join('\n')
}

function edit(root: string, file: string, change: (code: string) => string | null): boolean {
	const full = path.join(root, file)
	const changed = existsSync(full) ? change(readFileSync(full, 'utf8')) : null
	if (changed !== null) writeFileSync(full, changed)
	return changed !== null
}

function refused(reason: string): NewDomainResult {
	return { status: 'refused', reason }
}
