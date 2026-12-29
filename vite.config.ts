import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const packageJson = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
) as { version: string }

export default defineConfig(({ mode, command }) => ({
  base: mode === 'github-pages' ? '/Incremental-Idle/' : '/',
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    // Whether the new interface is in this build at all: VITE_UI=nova, or ?ui=nova in development.
    __UI_NOVA__: JSON.stringify(process.env.VITE_UI === 'nova' || command === 'serve'),
  },
  plugins: [
    {
      name: 'incremental-idle-version-manifest',
      generateBundle() {
        // The editor ships independently on the same site. Read its exact
        // published bytes, without checkout transformations on Windows.
        const pages = process.env.II_PAGES_SOURCE
        if (mode === 'github-pages' && pages) {
          if (!/^[a-f0-9]{40}$/.test(pages)) throw new Error('Expected a pinned Pages commit')
          for (const fileName of ['editor/index.html', 'autorizar-ia/index.html']) {
            const source = execFileSync('git', ['cat-file', 'blob', pages + ':' + fileName], { maxBuffer: 32 * 1024 * 1024 })
            this.emitFile({ type: 'asset', fileName, source })
          }
        }
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({
            version: packageJson.version,
            builtAt: new Date().toISOString(),
          }),
        })
      },
    },
    react(),
    tailwindcss(),
  ],
}))
