import { requestScope } from '@/lib/request/index.ts'
import { notReachable } from '@/utils/index.ts'

import { fetchPlans } from '../../upstream/fetchPlans.ts'
import type { Plan } from '../../index.ts'

export async function PricingPage() {
	const { services } = requestScope()
	const plans = await fetchPlans(services).catch((error: unknown) => {
		services.log.error({ err: error }, 'no plans to show')
		return null
	})
	return (
		<main>
			<title>Pricing</title>
			<h1>Pricing</h1>
			{plans === null ? (
				<p role="alert">The prices can’t be shown right now. Please try again in a minute.</p>
			) : (
				<ul>
					{plans.map(plan => (
						<li key={plan.name}>
							{plan.name}: {priceOf(plan)}
						</li>
					))}
				</ul>
			)}
		</main>
	)
}

function priceOf(plan: Plan): string {
	switch (plan.kind) {
		case 'free':
			return 'free'
		case 'paid':
			return `€${(plan.priceInCents / 100).toFixed(2)}`
		default:
			return notReachable(plan)
	}
}
