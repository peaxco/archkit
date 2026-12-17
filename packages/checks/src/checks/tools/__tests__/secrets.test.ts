import { expect, it } from 'vitest'

import { run } from '../../../lib/run.ts'
import { BACKEND } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { TOOLS } from '../catalog.ts'
import { runTool } from '../runTool.ts'

const SECRETS = TOOLS.find(tool => tool.check === 'secrets') ?? expect.unreachable('the catalog has no secrets check')
const HAS_GITLEAKS = run(process.cwd(), 'gitleaks', ['version']).status === 'finished'
/** In pieces, so no scan of this file finds it. */
const TOKEN = ['ghp_', 'aB3dE5fG7hJ9kL1mN3pQ5', 'rS7tU9vW1xY3zA5'].join('')

/** A secret committed and then taken off main again, so only `ref` still holds it. */
function secretOnlyOn(ref: string) {
	const repository = createRepository(BACKEND, {})
	repository.write('token.ts', `export const token = '${TOKEN}'\n`)
	repository.commit()
	repository.git('update-ref', ref, 'HEAD')
	repository.git('reset', '-q', '--hard', 'HEAD~1')
	return repository.project
}

it.runIf(HAS_GITLEAKS)('leaves out refs that are never pushed, such as checkpoints a tool keeps', () => {
	expect(runTool(SECRETS, secretOnlyOn('refs/tool/checkpoints/run'))).toEqual({ status: 'passed', check: 'secrets' })
})

it.runIf(HAS_GITLEAKS)('finds a secret on a branch that is not checked out', () => {
	expect(runTool(SECRETS, secretOnlyOn('refs/heads/side'))).toMatchObject({
		status: 'failed',
		findings: [{ rule: 'secrets/github-pat', file: 'token.ts', line: 1 }],
	})
})

it.runIf(HAS_GITLEAKS)('finds a secret on a tag', () => {
	expect(runTool(SECRETS, secretOnlyOn('refs/tags/v1'))).toMatchObject({ status: 'failed' })
})
