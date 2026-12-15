import { useSnapshot } from 'valtio'

import type { Theme } from '../../index.ts'
import { chooseTheme, themeState } from '../../state/themeState.ts'

const LABELS = { system: 'Same as my device', light: 'Light', dark: 'Dark' } satisfies Record<Theme, string>
const THEMES = ['system', 'light', 'dark'] as const satisfies readonly Theme[]

export function ThemePicker() {
	const { theme } = useSnapshot(themeState)
	return (
		<fieldset>
			<legend>Theme</legend>
			{THEMES.map(option => (
				<label key={option}>
					<input type="radio" name="theme" checked={theme === option} onChange={() => chooseTheme(option)} />
					{LABELS[option]}
				</label>
			))}
		</fieldset>
	)
}
