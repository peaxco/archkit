import { expect, it } from 'vitest'
import { render } from 'vitest-browser-react'

import { UserCard } from '../UserCard.tsx'

it('looks like a card', async () => {
	const screen = await render(<UserCard user={{ id: 'user-1', email: 'ada@example.com', status: 'active' }} />)
	await expect(screen.getByRole('article')).toMatchScreenshot('active')
})
