import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
// `npm run dev:offline` runs with the in-browser stand-in instead of a real Supabase project
const offline = import.meta.env.MODE === 'offline'

export const configured = offline || Boolean(url && key)
export const supabase = offline ? (await import('./local.js')).localClient : configured ? createClient(url, key) : null
