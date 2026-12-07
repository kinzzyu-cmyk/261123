import { build } from 'esbuild'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const entry = new URL('../netlify/generated/functions/fit-lms.mjs', import.meta.url)
const sdk = ['@google-cloud/firestore', '@google-cloud/storage']

// Inline the Firebase Auth dependency graph, including jwks-rsa and jose.
// Leave the Cloud SDKs for Netlify to trace with their regular Node layout.
const result = await build({
  absWorkingDir: root,
  entryPoints: ['netlify/functions/fit-lms.mjs'],
  outfile: 'netlify/generated/runtime/fit-lms.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: sdk,
  // Shared view helpers include a Vite-only asset URL.
  define: {
    'import.meta.env.BASE_URL': '"/"',
    __DEPLOY_PREVIEW__: JSON.stringify(process.env.CONTEXT === 'deploy-preview'),
  },
  metafile: true,
  write: false,
})

const imports = Object.values(result.metafile.outputs).flatMap(output => output.imports)
if (imports.some(item => item.external && /^(firebase-admin|jwks-rsa|jose)(\/|$)/.test(item.path))) {
  throw new Error('Firebase Auth dependencies must be bundled before Netlify packages the function.')
}

await mkdir(new URL('.', entry), { recursive: true })
await mkdir(new URL('../runtime/', entry), { recursive: true })
const [runtime] = result.outputFiles
await writeFile(runtime.path, runtime.contents)
// Keep this import dynamic so Netlify V2 traces the CJS file and its native
// require() edges without folding the prebundle into its ESM entry point.
await writeFile(entry, "const runtime = '../runtime/fit-lms.cjs'\nconst { default: fit } = await import(runtime)\nexport default fit.default\n")
console.log('Built fit-lms for Netlify Functions (Node.js 24).')
