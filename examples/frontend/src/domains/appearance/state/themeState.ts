import { proxy } from 'valtio'

import { themeSchema } from '../schemas/themeSchema.ts'
import type { Theme } from '../index.ts'

const KEY = 'theme'

/** Storage is outside data: somebody may have edited it, or an older version may have written it. */
const stored = themeSchema.safeParse(localStorage.getItem(KEY))

type ThemeState = { theme: Theme; choose: (theme: Theme) => void }

/** Changed only through choose, which also keeps the choice for the next visit. */
export const themeState: ThemeState = proxy({
	theme: stored.success ? stored.data : 'system',
	choose: (theme: Theme) => {
		themeState.theme = theme
		localStorage.setItem(KEY, theme)
	},
})
