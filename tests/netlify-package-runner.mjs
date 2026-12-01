import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { resolve } from 'node:path'
import { Writable } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function startPackagedFunction(entry) {
  const env = { ...process.env }
  delete env.NODE_OPTIONS
  const worker = fork(fileURLToPath(import.meta.url), ['--worker', resolve(entry)], {
    env,
    execArgv: ['--no-experimental-require-module'],
    serialization: 'advanced',
  })
  const ready = Promise.withResolvers()
  const requests = new Map()
  let nextId = 0
  function stopped(error) {
    ready.reject(error)
    for (const request of requests.values()) request.reject(error)
    requests.clear()
  }
  worker.once('error', stopped)
  worker.once('exit', (code, signal) => stopped(new Error(`Packaged function runner stopped (${code ?? signal}).`)))
  worker.on('message', message => {
    if (message.ready) {
      ready.resolve()
      return
    }
    const request = requests.get(message.id)
    if (!request) return
    requests.delete(message.id)
    if (message.error) request.reject(new Error(`Packaged invocation failed: ${message.error}`))
    else request.resolve(new Response(message.status === 204 ? null : message.body, {
      status: message.status, headers: message.headers,
    }))
  })
  return {
    async invoke(request, { ip }) {
      await ready.promise
      const id = ++nextId
      const body = Buffer.from(await request.arrayBuffer())
      const reply = Promise.withResolvers()
      requests.set(id, reply)
      worker.send({ id, url: request.url, method: request.method, headers: Object.fromEntries(request.headers), body, ip }, error => {
        if (!error) return
        requests.delete(id)
        reply.reject(error)
      })
      return reply.promise
    },
    close() { worker.kill() },
  }
}

if (process.argv[2] === '--worker') {
  assert.equal(process.features.require_module, false)
  assert.equal(process.env.NODE_OPTIONS, undefined)
  // AWS supplies this interface in production. Use the real Netlify bootstrap
  // and simulate just Lambda's response stream in the local test process.
  globalThis.awslambda = {
    streamifyResponse: handler => handler,
    HttpResponseStream: {
      from(stream, metadata) {
        stream.metadata = metadata
        return stream
      },
    },
  }
  const { handler } = await import(pathToFileURL(process.argv[3]).href)
  process.on('message', async ({ id, url, method, headers, body, ip }) => {
    try {
      const chunks = []
      const stream = new Writable({
        write(chunk, _encoding, done) {
          chunks.push(chunk)
          done()
        },
      })
      await handler({
        rawUrl: url, httpMethod: method, headers: { ...headers, 'x-nf-client-connection-ip': ip },
        body: body.toString('base64'), isBase64Encoded: true,
      }, stream, { awsRequestId: 'fit-test-' + id, getRemainingTimeInMillis: () => 60_000 })
      const metadata = stream.metadata
      const responseHeaders = Object.entries(metadata.multiValueHeaders ?? metadata.headers ?? {})
        .flatMap(([key, values]) => [values].flat().map(value => [key, value]))
      process.send({ id, status: metadata.statusCode, headers: responseHeaders, body: Buffer.concat(chunks) })
    } catch (error) {
      process.send({ id, error: error.code ?? error.name })
    }
  })
  process.send({ ready: true })
}
