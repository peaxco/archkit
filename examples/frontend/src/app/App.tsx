import { ThemePicker } from '#src/domains/appearance/features/index.ts'
import { SignIn } from '#src/domains/signIn/features/index.ts'
import { UserProfile } from '#src/domains/user/features/index.ts'

export function App() {
	return (
		<main>
			<h1>demo</h1>
			<SignIn />
			<UserProfile id="b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11" />
			<ThemePicker />
			{/* archkit new-domain adds features above this line */}
		</main>
	)
}
