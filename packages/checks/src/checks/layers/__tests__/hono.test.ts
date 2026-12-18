import { expect, it } from 'vitest'

import { BACKEND, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const USER = 'src/domains/user'
const check = (file: string, code: string, config: object = BACKEND) =>
	summary(layers(createTypedProject(config, { [file]: code }))).filter(line => line.startsWith('layers/hono'))

it.each([
	[`${USER}/utils/forward.ts`, "import type { HonoRequest } from 'hono'"],
	[`${USER}/actions/getUser.ts`, "import { getCookie } from 'hono/cookie'"],
	[`${USER}/schemas/userSchema.ts`, "import { createRoute, z } from '@hono/zod-openapi'"],
	[`${USER}/constants.ts`, "import { HTTPException } from 'hono/http-exception'"],
])('reports Hono in %s', (file, code) => {
	expect(check(file, code)).toEqual([`layers/hono-outside-routes ${file}:1`])
})

it.each([
	[`${USER}/routes/forward.ts`, "import { Hono } from 'hono'"],
	[`${USER}/routes/getUserRoute/part.ts`, "import type { Context } from 'hono'"],
	[`${USER}/schemas/userSchema.ts`, "import { z } from '@hono/zod-openapi'"],
	[`${USER}/constants.ts`, "import type { ContentfulStatusCode } from 'hono/utils/http-status'"],
	['src/app/createApp.ts', "import { Hono } from 'hono'"],
	['src/lib/errors/index.ts', "import { HTTPException } from 'hono/http-exception'"],
])('accepts Hono in %s: %s', (file, code) => {
	expect(check(file, code)).toEqual([])
})

it('checks backends only', () => {
	expect(check(`${USER}/utils/forward.ts`, "import { hc } from 'hono/client'", FRONTEND)).toEqual([])
})
