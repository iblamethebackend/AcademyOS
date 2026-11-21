import {defineConfig} from 'vitest/config';

// Unit tests cover the pure domain modules in src/lib. They run in Node —
// no DOM, Supabase or Next.js server is involved.
export default defineConfig({
 test:{
  environment:'node',
  include:['src/**/*.test.ts'],
 },
});
