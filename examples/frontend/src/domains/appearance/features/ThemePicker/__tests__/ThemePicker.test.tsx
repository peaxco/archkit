import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

// The state reads storage when it is first imported, so every test imports it again.
const open = async () => {
	vi.resetModules()
	const { ThemePicker } = await import('../ThemePicker.tsx')
	return render(<ThemePicker />)
}
const choice = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name })

beforeEach(() => localStorage.clear())

it('remembers the choice for the next visit', async () => {
	const { unmount } = await open()
	expect(choice('Same as my device').checked).toBe(true)
	await userEvent.click(choice('Dark'))
	expect(choice('Dark').checked).toBe(true)
	unmount()
	await open()
	expect(choice('Dark').checked).toBe(true)
})

it('ignores a stored value it does not know', async () => {
	localStorage.setItem('theme', 'neon')
	await open()
	expect(choice('Same as my device').checked).toBe(true)
})
