import { proxy } from 'valtio'

import type { Theme } from '../index.ts'
import { themeSchema } from '../schemas/themeSchema.ts'

const KEY = 'theme'

/** Storage is outside data: somebody may have edited it, or an older version may have written it. */
const stored = themeSchema.safeParse(localStorage.getItem(KEY))

export const themeState: { theme: Theme } = proxy({ theme: stored.success ? stored.data : 'system' })

export function chooseTheme(theme: Theme): void {
	themeState.theme = theme
	localStorage.setItem(KEY, theme)
}
