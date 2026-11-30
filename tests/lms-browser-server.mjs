import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { createServer as httpServer } from 'node:http'
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { createServer } from 'vite'
import { createHandler } from '../netlify/functions/fit-lms.mjs'

const projectId = 'demo-todays-fit'
for (const [name, port] of Object.entries({ FIREBASE_AUTH_EMULATOR_HOST: 9099, FIRESTORE_EMULATOR_HOST: 8080, FIREBASE_STORAGE_EMULATOR_HOST: 9199 })) {
  assert.ok(!process.env[name] || process.env[name] === `127.0.0.1:${port}`, `${name} must point to a local emulator.`)
  process.env[name] = `127.0.0.1:${port}`
}
Object.assign(process.env, {
  VITE_TODAYS_FIT_GOOGLE_AUTH: 'auto',
  VITE_FIREBASE_API_KEY: 'local-testing', VITE_FIREBASE_AUTH_DOMAIN: projectId + '.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: projectId, VITE_FIREBASE_STORAGE_BUCKET: projectId + '.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123456', VITE_FIREBASE_APP_ID: '1:123456:web:local',
})
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const app = initializeApp({ projectId, storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  credential: cert({ projectId, privateKey, clientEmail: `emulator@${projectId}.iam.gserviceaccount.com` }),
}, 'fit-browser-test')
const auth = getAuth(app)
const db = getFirestore(app)
const handler = createHandler(() => ({ auth, db, bucket: getStorage(app).bucket(), pepper: 'emulator-test-pepper-with-32-characters' }))
const runId = randomBytes(6).toString('hex')
const googleToken = { sub: runId, email: `${runId}@example.test`, email_verified: true }
const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=local-testing', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ requestUri: 'http://127.0.0.1:4181', returnSecureToken: true,
    postBody: new URLSearchParams({ providerId: 'google.com', id_token: JSON.stringify(googleToken) }).toString(),
  }),
})
assert.equal(response.status, 200)
const { localId } = await response.json()
await db.collection('todaysFitTeacherRoles').doc(localId).set({ active: true })
const site = 'http://127.0.0.1:4181'
const server = httpServer(async (req, res) => {
  try {
    const url = new URL(req.url, site)
    if (url.pathname === '/__test-teacher') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ googleToken }))
      return
    }
    if (url.pathname !== '/.netlify/functions/fit-lms') { vite.middlewares(req, res); return }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const upstream = await handler(new Request(url, { method: req.method, headers: req.headers, body: Buffer.concat(chunks) }), { ip: req.socket.remoteAddress })
    res.writeHead(upstream.status, Object.fromEntries(upstream.headers))
    res.end(Buffer.from(await upstream.arrayBuffer()))
  } catch {
    res.writeHead(500)
    res.end()
  }
})
const vite = await createServer({
  mode: 'lms-emulator',
  server: { middlewareMode: true, ws: { server }, forwardConsole: false },
})
server.listen(4181, '127.0.0.1', () => console.log('Firebase 브라우저 검증 서버 ' + site))
process.on('SIGINT', () => server.close(() => { void vite.close().then(() => process.exit()) }))
