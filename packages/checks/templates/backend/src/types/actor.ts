/** Who is calling. Every action takes one and decides what it may do. */
export type Actor =
	| { readonly kind: 'user'; readonly userId: string }
	| { readonly kind: 'admin'; readonly userId: string }
	| { readonly kind: 'system'; readonly job: string }
