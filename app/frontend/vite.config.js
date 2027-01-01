import { defineConfig } from 'vite'

export default defineConfig({
  // The build travels without node_modules, so it carries the license texts of everything inside it.
  build: { license: { fileName: 'assets/licenses.md' } },
})
