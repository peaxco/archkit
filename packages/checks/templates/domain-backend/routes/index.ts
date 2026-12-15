import { Hono } from 'hono'

import type { AppEnv } from '#src/types/appEnv.ts'
import { get__Domain__Route } from './get__Domain__/index.ts'

export const __domain__Routes = new Hono<AppEnv>().route('/', get__Domain__Route)
