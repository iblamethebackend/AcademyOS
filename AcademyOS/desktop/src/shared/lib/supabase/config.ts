export const liveSupabase=process.env.NEXT_PUBLIC_SUPABASE_ENABLED==='true';
export const googleAuthEnabled=liveSupabase&&process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED==='true';
export function supabaseConfig(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;if(!url||!key)throw new Error('Supabase URL and public key are not configured.');return {url,key}}
