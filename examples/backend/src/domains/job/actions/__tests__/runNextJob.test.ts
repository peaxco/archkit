import { expect, it } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'
import type { Services } from '@/types/services.ts'

import { MAX_ATTEMPTS } from '../../constants/MAX_ATTEMPTS.ts'
import { jobTable } from '../../models/jobTable.ts'
import { enqueueJob, runNextJob } from '../index.ts'
import type { Job } from '../../index.ts'

const jobFor = (userId: string): Job => ({ kind: 'sendUserDisabledEmail', userId })
const FIRST = jobFor('b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11')
const SECOND = jobFor('0d9a7c34-8e21-4f5b-b6c7-1a2b3c4d5e6f')

const working = { sendUserDisabledEmail: () => Promise.resolve() }
const failing = { sendUserDisabledEmail: () => Promise.reject(new Error('mail server is down')) }

const passTime = ({ db }: Services) => db.update(jobTable).set({ runAt: new Date(0) })

it('goes on with other jobs when one fails, and tries that one again later', async () => {
	const services = await createTestServices()
	await enqueueJob(services, FIRST)
	expect(await runNextJob(services, failing)).toBe('failed')
	await enqueueJob(services, SECOND)
	const done: Job[] = []
	const remembering = { sendUserDisabledEmail: async (job: Job) => void done.push(job) }
	expect(await runNextJob(services, remembering)).toBe('finished')
	expect(await runNextJob(services, remembering)).toBe('idle')
	await passTime(services)
	expect(await runNextJob(services, remembering)).toBe('finished')
	expect(done).toEqual([SECOND, FIRST])
	expect(await services.db.select().from(jobTable)).toEqual([])
})

it('gives up after the last try, but keeps the job', async () => {
	const services = await createTestServices()
	await enqueueJob(services, FIRST)
	const outcomes: string[] = []
	for (let attempt = 0; attempt <= MAX_ATTEMPTS; attempt++) {
		await passTime(services)
		outcomes.push(await runNextJob(services, failing))
	}
	expect(outcomes).toEqual([...Array<string>(MAX_ATTEMPTS - 1).fill('failed'), 'givenUp', 'idle'])
	expect(await services.db.select().from(jobTable)).toMatchObject([{ payload: FIRST, status: 'givenUp' }])
})

it('also gives up when the process died during the last try', async () => {
	const services = await createTestServices()
	await enqueueJob(services, FIRST)
	await services.db.update(jobTable).set({ attempts: MAX_ATTEMPTS })
	expect(await runNextJob(services, working)).toBe('givenUp')
	expect(await services.db.select().from(jobTable)).toMatchObject([{ payload: FIRST, status: 'givenUp' }])
})

it('is not stopped by a job that an older version wrote', async () => {
	const services = await createTestServices()
	await services.db.insert(jobTable).values({ payload: { kind: 'noLongerKnown' }, runAt: new Date(0) })
	await enqueueJob(services, FIRST)
	expect(await runNextJob(services, working)).toBe('failed')
	expect(await runNextJob(services, working)).toBe('finished')
})
