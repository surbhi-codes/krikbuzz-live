import { build } from 'esbuild'
import { cpSync } from 'node:fs'
cpSync('public', 'dist', { recursive: true })
await build({
  entryPoints: ['client/main.jsx'],
  external: ['/stadium.jpg'],
  bundle: true,
  minify: true,
  jsx: 'automatic',
  outfile: 'dist/main.js',
  loader: { '.woff2': 'file' },
  assetNames: '[name]',
  define: { 'process.env.NODE_ENV': '"production"' }
})
