// The queue keeps at most one server write in flight and never advances the
// accepted revision without a successful server response.
export function createDraftSaver({ revision, initial, read, write, report, delay = 1800 }) {
  let next = 0
  let acknowledged = 0
  let timer
  let pending
  let stopped = false
  let blocked = null
  let savedSnapshot = initial === undefined ? undefined : JSON.stringify(initial)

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
          const serialized = JSON.stringify(snapshot)
          if (serialized === savedSnapshot) {
            acknowledged = sent
            report('saved', { revision })
            continue
          }
          report('saving')
          const result = await write(snapshot, revision)
          if (stopped) return
          revision = result.revision
          acknowledged = sent
          savedSnapshot = serialized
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
      if (next === acknowledged && savedSnapshot !== undefined && JSON.stringify(read()) === savedSnapshot) return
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
