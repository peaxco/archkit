import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { renderWithQueries } from '#src/testing/renderWithQueries.tsx'
import { App } from '../App.tsx'

it('keeps its heading while the backend is unreachable', () => {
	renderWithQueries(<App />)
	expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('__name__')
})
