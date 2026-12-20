// The display is a plain-text message editor. Only the Wasm verifier can
// set the live verdict. Both signature and verification key stay fixed.
const byId = id => document.getElementById(id)
const message = byId('message')
const original = message.defaultValue
const envelope = byId('envelope')
const fixture = JSON.parse(envelope.textContent)
const key = new TextEncoder().encode(byId('key').textContent)
const fold = byId('fold')
const edit = byId('edit')
const reset = byId('reset')
const controls = [message, edit, fold, reset]
const desktop = () => innerWidth >= 800 && !navigator.maxTouchPoints

function fallback() {
  for (const control of controls) control.disabled = true
  message.value = original
  envelope.textContent = JSON.stringify(fixture)
  fold.checked = false
  byId('count').textContent = 'Example'
  byId('result').dataset.state = 'static'
  byId('status').textContent = 'Static example'
  byId('explanation').textContent = 'Live verification is unavailable. Use the CLI example below to check this document.'
}

// @big_o {"function":"demo.start","id":"wasm_load","n":"module bytes","work":"base64 characters decoded","model":"O(n)"}
async function start() {
  const wasm = Uint8Array.from(atob(byId('wasm').textContent), c => c.charCodeAt(0))
  const {instance} = await WebAssembly.instantiate(wasm, {})
  const api = instance.exports
  const memory = new Uint8Array(api.memory.buffer, api.buffer(), api.capacity())
  const encoder = new TextEncoder()
  const decoder = new TextDecoder('utf-8', {fatal: true})

  // @big_o {"function":"demo.start.refresh","id":"message_change","n":"UTF-8 message bytes","work":"bytes encoded and verified","model":"O(n)"}
  function refresh() {
    try {
      const bytes = encoder.encode(message.value)
      memory.set(bytes)
      const size = api.encode(bytes.length)
      if (size < 0) throw Error('Encoding failed')
      const data = decoder.decode(memory.subarray(0, size))
      const text = JSON.stringify({...fixture, data})
      const wire = fold.checked ? text.replace(/.{32}(?=.)/gu, '$&\r\n') : text
      const input = encoder.encode(wire)
      memory.set(input)
      memory.set(key, input.length)
      const valid = api.verify(input.length, key.length) === 1
      envelope.textContent = wire
      byId('count').textContent = bytes.length + (bytes.length === 1 ? ' byte' : ' bytes')
      byId('result').dataset.state = valid ? 'valid' : 'invalid'
      byId('status').textContent = valid ? 'Signature valid' : 'Signature rejected'
      byId('explanation').textContent = valid
        ? fold.checked ? 'Line breaks changed the envelope. The signed bytes still match.' : 'The message matches the signature under the public test key.'
        : 'The signed bytes changed. Sigil would return no payload to your application.'
    } catch {
      fallback()
    }
  }
  for (const control of controls) control.disabled = false
  message.value = original
  fold.checked = false
  message.oninput = fold.onchange = refresh
  edit.onclick = () => {
    message.value = original.replace('max_major = "1"', 'max_major = "2"')
    refresh()
    const offset = message.value.indexOf('"2"') + 1
    message.setSelectionRange(offset, offset + 1)
    if (desktop()) message.focus({preventScroll:true})
  }
  reset.onclick = () => {
    message.value = original
    fold.checked = false
    message.scrollTop = 0
    refresh()
  }
  refresh()
  if (!location.hash && desktop())
    message.focus({preventScroll:true})
}
start().catch(fallback)
