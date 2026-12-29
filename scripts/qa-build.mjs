import { build } from 'vite'

// Exercise the Pages base path and normal bundle splitting without a deployable account.
await build({
  mode: 'github-pages',
  envFile: false,
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:1'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('synthetic-qa-key'),
  },
  build: { outDir: '.qa/pages' },
})
