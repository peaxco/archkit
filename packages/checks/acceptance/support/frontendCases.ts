import {
	liveTestWithoutConfig,
	notOneValue,
	readsEnvironment,
	ruleSwitchedOff,
	STRAY_TEST,
	USER,
	unused,
} from './brokenCase.ts'
import { SHARED } from './sharedCases.ts'
import type { BrokenCase } from './brokenCase.ts'

export const BROKEN_FRONTEND: readonly BrokenCase[] = [
	...SHARED,
	liveTestWithoutConfig(),
	...notOneValue('components'),
	ruleSwitchedOff(['frontend']),
	readsEnvironment('import.meta.env'),
	{ name: 'a test next to its source', files: STRAY_TEST, expected: ['structure/test-outside-tests-folder'] },
	unused(
		'fetch outside src/lib/http',
		`${USER}/api/ping.ts`,
		"export const ping = () => fetch('/ping')",
		'layers/request-outside-http',
	),
	unused(
		'a beacon outside src/lib/http',
		`${USER}/api/ping.ts`,
		"export const ping = () => navigator.sendBeacon('/ping')",
		'layers/request-outside-http',
	),
	unused(
		'a message that no schema reads',
		`${USER}/utils/readRole.ts`,
		'export const readRole = (event: MessageEvent): { role: string } => event.data',
		'layers/unchecked-value',
	),
	unused(
		'an answer of axios with a promised type',
		'src/lib/http/load.ts',
		[
			"import axios from 'axios'",
			'',
			'export const load = (url: string): Promise<{ role: string }> =>',
			'	axios.get<{ role: string }>(url).then(answer => answer.data)',
		].join('\n'),
		'layers/unchecked-value',
	),
	unused(
		'messages in a list that no schema reads',
		`${USER}/utils/readRoles.ts`,
		'export const readRoles = (events: MessageEvent[]): string[] => events.map(event => event.data)',
		'layers/unchecked-value',
	),
	unused(
		'fetch under another name',
		`${USER}/api/ping.ts`,
		"const call = fetch\n\nexport const ping = () => call('/ping')",
		'layers/request-outside-http',
	),
	unused(
		'fetch taken out of window',
		`${USER}/api/ping.ts`,
		"const { fetch: call } = window\n\nexport const ping = () => call('/ping')",
		'layers/request-outside-http',
	),
	unused(
		'a component that loads its own data',
		`${USER}/components/UserName.tsx`,
		[
			"import { useUser } from '../hooks/index.ts'",
			'',
			'export function UserName({ id }: { readonly id: string }) {',
			'	return <p>{useUser(id).status}</p>',
			'}',
		].join('\n'),
		'layers/direction',
	),
	unused(
		'a field kept in useState',
		`${USER}/components/NameField.tsx`,
		[
			"import { useState } from 'react'",
			'',
			'export function NameField() {',
			"	const [name, setName] = useState('')",
			'	return <input aria-label="Name" value={name} onChange={event => setName(event.target.value)} />',
			'}',
		].join('\n'),
		'biome/plugin',
	),
	unused(
		'a form with its own handler named handleSubmit',
		`${USER}/components/NameForm.tsx`,
		[
			'type Props = { readonly handleSubmit: () => void }',
			'',
			'export function NameForm({ handleSubmit }: Props) {',
			'	return (',
			'		<form onSubmit={handleSubmit}>',
			'			<button type="submit">Save</button>',
			'		</form>',
			'	)',
			'}',
		].join('\n'),
		'biome/plugin',
	),
]
