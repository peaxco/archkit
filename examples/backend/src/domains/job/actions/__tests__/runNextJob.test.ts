import { expect, it } from 'vitest'

import { createTestServices } from '#src/testing/createTestServices.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { MAX_ATTEMPTS } from '../../constants/MAX_ATTEMPTS.ts'
import type { Job } from '../../index.ts'
import { jobTable } from '../../models/jobTable.ts'
import { enqueueJob, runNextJob } from '../index.ts'

const SYSTEM: Actor = { kind: 'system', job: 'test' }
const USER: Actor = { kind: 'user', userId: 'user-1' }
const jobFor = (userId: string): Job => ({ kind: 'sendUserDisabledEmail', userId })
const FIRST = jobFor('b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11')
const SECOND = jobFor('0d9a7c34-8e21-4f5b-b6c7-1a2b3c4d5e6f')

const working = { sendUserDisabledEmail: () => Promise.resolve() }
const failing = { sendUserDisabledEmail: () => Promise.reject(new Error('mail server is down')) }

const passTime = ({ db }: Services) => db.update(jobTable).set({ runAt: new Date(0) })

it('goes on with other jobs when one fails, and tries that one again later', async () => {
	const services = await createTestServices()
	await enqueueJob(SYSTEM, services, FIRST)
	expect(await runNextJob(SYSTEM, services, failing)).toBe('failed')
	await enqueueJob(SYSTEM, services, SECOND)
	const done: Job[] = []
	const remembering = { sendUserDisabledEmail: async (job: Job) => void done.push(job) }
	expect(await runNextJob(SYSTEM, services, remembering)).toBe('finished')
	expect(await runNextJob(SYSTEM, services, remembering)).toBe('idle')
	await passTime(services)
	expect(await runNextJob(SYSTEM, services, remembering)).toBe('finished')
	expect(done).toEqual([SECOND, FIRST])
	expect(await services.db.select().from(jobTable)).toEqual([])
})

it('gives up after the last try, but keeps the job', async () => {
	const services = await createTestServices()
	await enqueueJob(SYSTEM, services, FIRST)
	const outcomes: string[] = []
	for (let attempt = 0; attempt <= MAX_ATTEMPTS; attempt++) {
		await passTime(services)
		outcomes.push(await runNextJob(SYSTEM, services, failing))
	}
	expect(outcomes).toEqual([...Array<string>(MAX_ATTEMPTS - 1).fill('failed'), 'givenUp', 'idle'])
	expect(await services.db.select().from(jobTable)).toMatchObject([{ payload: FIRST, status: 'givenUp' }])
})

it('also gives up when the process died during the last try', async () => {
	const services = await createTestServices()
	await enqueueJob(SYSTEM, services, FIRST)
	await services.db.update(jobTable).set({ attempts: MAX_ATTEMPTS })
	expect(await runNextJob(SYSTEM, services, working)).toBe('givenUp')
	expect(await services.db.select().from(jobTable)).toMatchObject([{ payload: FIRST, status: 'givenUp' }])
})

it('is not stopped by a job that an older version wrote', async () => {
	const services = await createTestServices()
	await services.db.insert(jobTable).values({ payload: { kind: 'noLongerKnown' }, runAt: new Date(0) })
	await enqueueJob(SYSTEM, services, FIRST)
	expect(await runNextJob(SYSTEM, services, working)).toBe('failed')
	expect(await runNextJob(SYSTEM, services, working)).toBe('finished')
})

it('lets no user add or run jobs', async () => {
	const services = await createTestServices()
	await expect(enqueueJob(USER, services, FIRST)).rejects.toMatchObject({ code: 'FORBIDDEN' })
	await expect(runNextJob(USER, services, working)).rejects.toMatchObject({ code: 'FORBIDDEN' })
})
