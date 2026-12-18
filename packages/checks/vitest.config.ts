import { defineConfig } from 'vitest/config'

const MINUTE = 60_000

// Under an older Node the tests fail by the dozen with errors that don't name the cause, such as "Map.groupBy is not a
// function". package.json says which Node archkit needs; nothing installs it, so say it here.
const [major = 0, minor = 0] = process.versions.node.split('.').map(Number)
if (major < 24 || (major === 24 && minor < 15)) {
	throw new Error(`archkit needs Node 24.15 or newer, and this is ${process.version}. Run: nvm use`)
}

// In a worktree, git tells its hooks which repository they belong to. The tests make repositories of their own, and with
// these set, their git init and git commit would change archkit's.
for (const name of Object.keys(process.env).filter(key => key.startsWith('GIT_'))) {
	Reflect.deleteProperty(process.env, name)
}

export default defineConfig({
	test: {
		projects: [
			{ test: { name: 'unit', include: ['src/**/__tests__/*.test.ts'], testTimeout: 30_000 } },
			{
				test: {
					// Generates real projects and runs the real tools on them, so it takes minutes.
					name: 'acceptance',
					include: ['acceptance/*.test.ts', 'acceptance/quick/*.test.ts'],
					testTimeout: 10 * MINUTE,
					hookTimeout: 5 * MINUTE,
					fileParallelism: false,
				},
			},
			{
				test: {
					// The examples and the evals' projects at the fast stage: what a pull request needs, in minutes.
					name: 'acceptance-quick',
					include: ['acceptance/quick/*.test.ts'],
					testTimeout: 10 * MINUTE,
					hookTimeout: 5 * MINUTE,
					fileParallelism: false,
				},
			},
		],
	},
})
