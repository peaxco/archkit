import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { UserCard } from '../UserCard.tsx'
import type { User } from '../../index.ts'

const base = { id: 'user-1', email: 'ada@example.com' }

it.each<[User, string]>([
	[{ ...base, status: 'pendingConfirmation' }, 'Waiting for confirmation'],
	[{ ...base, status: 'active' }, 'Active'],
	[{ ...base, status: 'disabled', disabledReason: 'abuse' }, 'Disabled because of abuse'],
	[{ ...base, status: 'disabled', disabledReason: 'userRequest' }, 'Disabled at their own request'],
])('describes $status', (user, text) => {
	render(<UserCard user={user} />)
	expect(screen.getByRole('paragraph').textContent).toBe(text)
})
