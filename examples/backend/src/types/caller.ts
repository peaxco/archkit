/**
 * Who asks an action to do something. The middleware in createApp finds it for each request. A job or a webhook that
 * calls actions gets a kind of its own here, named after it, and proves who it is its own way.
 */
export type Caller = { readonly kind: 'user'; readonly userId: string }
