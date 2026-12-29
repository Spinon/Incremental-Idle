import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'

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
