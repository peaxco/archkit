import { ThemePicker } from '@/domains/appearance/features/index.ts'
import { SignIn } from '@/domains/signIn/features/index.ts'
import { UserProfile } from '@/domains/user/features/index.ts'

export function App() {
	return (
		<main>
			<h1>demo</h1>
			<SignIn />
			<UserProfile id="b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11" />
			<ThemePicker />
		</main>
	)
}
