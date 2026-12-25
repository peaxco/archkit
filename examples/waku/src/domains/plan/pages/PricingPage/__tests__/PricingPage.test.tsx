import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'
import { fakeNetwork } from '@/testing/fakeNetwork.ts'

import { PricingPage } from '../PricingPage.tsx'

const show = async () => {
	const { scope } = await createTestScope()
	return renderToStaticMarkup(await runInScope(scope, PricingPage))
}

it('shows each plan with its price, and asks the service once for all visitors', async () => {
	const { answers } = fakeNetwork()
	const plans = [
		{ kind: 'free', name: 'Starter' },
		{ kind: 'paid', name: 'Team', priceInCents: 1250 },
	]
	answers.mockImplementation(() => Promise.resolve(Response.json(plans)))
	expect(await show()).toContain('<li>Starter: free</li><li>Team: €12.50</li>')
	expect(await show()).toContain('Team')
	expect(answers.mock.calls.map(([url]) => url)).toEqual([new URL('http://billing.test/plans')])
})

it('says so when the service is down', async () => {
	const { answers } = fakeNetwork()
	answers.mockRejectedValue(new TypeError('no connection'))
	const html = await show()
	expect(html).toContain('<p role="alert">The prices')
	expect(html).not.toContain('<ul>')
})
