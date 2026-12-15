import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'

import { createQueryClient } from '#src/lib/query/createQueryClient.ts'

/** Renders with an empty cache, so tests never see each other's data. */
export function renderWithQueries(element: ReactElement) {
	return render(<QueryClientProvider client={createQueryClient()}>{element}</QueryClientProvider>)
}
