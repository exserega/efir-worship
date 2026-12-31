import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Сборка переносится на пульт без node_modules.
export default defineConfig({
  plugins: [{
    name: 'efir-font-licenses',
    generateBundle() {
      const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8'))
      const licenses = Object.keys(dependencies)
        .filter(name => name.startsWith('@fontsource-variable/') || name.startsWith('@fontsource/'))
        .map(name => name + '\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
      this.emitFile({ type: 'asset', fileName: 'assets/font-licenses.txt', source: licenses.join('\n\n') })
    },
  }],
})
