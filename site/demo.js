// Single-use bootstrap. Elm replaces the static article and owns the page.
// Only the public example, local Wasm and native text selection cross here.
;(() => {
  const root = document.getElementById('app')
  const read = (selector) => root.querySelector(selector).textContent
  const flags = {
    message: read('#message'),
    envelope: read('#envelope'),
    key: read('#key'),
    lead: read('.lead'),
    wireCopy: root.querySelector('#wire p').lastChild.textContent,
    project: root.querySelector('#wire a').href,
    repo: root.querySelector('nav a:last-child').href.replace(/\/$/, ''),
    console: read('#cli pre'),
    licenses: read('footer + details pre')
  }
  const app = Elm.Main.init({ node: root, flags })
  const { request, response, editorFocus } = app.ports
  const encoder = new TextEncoder()
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const key = encoder.encode(flags.key)

  // Elm requests selection only after an explicit preset, mode switch or
  // reset. Never interrupt an ongoing drag, touch keyboard or fragment jump.
  editorFocus.subscribe(({ action, offset }) => {
    if (!Number.isSafeInteger(offset) || offset < 0) return
    requestAnimationFrame(() => {
      const field = document.getElementById('message')
      if (!field || field.disabled) return
      if (action === 'reset') {
        field.scrollTop = 0
        return
      }
      if (action === 'start' && (location.hash || document.activeElement !== document.body)) return
      if (action === 'switch') field.scrollIntoView({ block: 'nearest' })
      if (innerWidth < 800 || navigator.maxTouchPoints) return
      if (action === 'select') field.setSelectionRange(offset, offset + 1)
      field.focus({ preventScroll: true })
    })
  })

  // @big_o {"function":"demo.bridge","id":"wasm_request","n":"input bytes","work":"bytes copied and checked","model":"O(n)"}
  function bridge(api, memory, { id, operation, text }) {
    if (!Number.isSafeInteger(id) || id < 1 || typeof text !== 'string' || text.length > memory.length)
      throw Error('Invalid request')
    const bytes = encoder.encode(text)
    memory.set(bytes)
    const reply = { id, bytes: bytes.length }
    if (operation === 'encode') {
      const size = api.encode(bytes.length)
      if (size < 0 || size > memory.length) throw Error('Encoding failed')
      return { ...reply, kind: 'encoded', data: decoder.decode(memory.subarray(0, size)) }
    }
    if (operation !== 'verify') throw Error('Unknown operation')
    memory.set(key, bytes.length)
    const size = api.inspect(bytes.length, key.length)
    if (size === -65) return { ...reply, kind: 'malformed' }
    if (size === -1) return { ...reply, kind: 'rejected' }
    if (size < 0 || size > bytes.length) throw Error('Verification failed')
    return { ...reply, kind: 'verified', payload: decoder.decode(memory.subarray(0, size)) }
  }

  // @big_o {"function":"demo.boot","id":"wasm_load","n":"module bytes","work":"base64 characters decoded","model":"O(n)"}
  async function boot() {
    const wasm = Uint8Array.from(atob(document.getElementById('wasm').textContent), (c) => c.charCodeAt(0))
    const { instance } = await WebAssembly.instantiate(wasm, {})
    const api = instance.exports
    const memory = new Uint8Array(api.memory.buffer, api.buffer(), api.capacity())
    request.subscribe((input) => {
      let answer
      try {
        answer = bridge(api, memory, input)
      } catch {
        answer = { id: input?.id, kind: 'failed' }
      }
      response.send(answer)
    })
    response.send({ kind: 'ready' })
  }

  boot().catch(() => response.send({ kind: 'unavailable' }))
})()
