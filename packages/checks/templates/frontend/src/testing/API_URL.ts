import { env } from '@/env.ts'

/** Where the app sends its requests, and so where the tests answer them. */
export const API_URL = env().VITE_API_URL
