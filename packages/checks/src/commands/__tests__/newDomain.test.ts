import { expect, it } from 'vitest'

import { BACKEND, createProject } from '../../testing/createProject.ts'
import { newDomain } from '../newDomain.ts'

it.each(['coverage', 'drizzle', 'generated'])('refuses a domain called %s, which no tool would check', name => {
	expect(newDomain(createProject(BACKEND, {}), name)).toEqual({
		status: 'refused',
		reason: `Tools skip every folder called "${name}". Choose a more exact name.`,
	})
})
