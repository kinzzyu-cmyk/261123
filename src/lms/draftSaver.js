// The queue keeps at most one server write in flight and never advances the
// accepted revision without a successful server response.
export function createDraftSaver({ revision, read, write, report, delay = 850 }) {
  let next = 0
  let acknowledged = 0
  let timer
  let pending
  let stopped = false
  let blocked = null

  function flush() {
    clearTimeout(timer)
    if (stopped) return Promise.resolve()
    if (blocked) return Promise.reject(blocked)
    if (pending) return pending
    if (next === acknowledged) return Promise.resolve()
    pending = (async () => {
      while (!stopped && acknowledged !== next) {
        const sent = next
        try {
          const snapshot = structuredClone(read())
          report('saving')
          const result = await write(snapshot, revision)
          if (stopped) return
          revision = result.revision
          acknowledged = sent
          report('saved', result)
        } catch (error) {
          if (!stopped) {
            if (error.status === 409) blocked = error
            report(blocked ? 'conflict' : 'error', error)
          }
          throw error
        }
      }
    })().finally(() => { pending = null })
    return pending
  }

  return {
    enqueue(immediate = false) {
      if (stopped) return
      ++next
      clearTimeout(timer)
      if (blocked) return
      report('pending')
      if (immediate) void flush().catch(() => {})
      else timer = setTimeout(() => { void flush().catch(() => {}) }, delay)
    },
    flush,
    get revision() { return revision },
    get dirty() { return next !== acknowledged },
    stop() { stopped = true; clearTimeout(timer) },
  }
}
