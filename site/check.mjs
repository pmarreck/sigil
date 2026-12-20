import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync, existsSync} from 'node:fs'
import {join} from 'node:path'

const path = join(process.argv[2], 'README.html')
assert.ok(existsSync(path), 'the site must provide a standalone README.html')
const html = readFileSync(path, 'utf8')
assert.ok(html.includes('Elm.Main.init('), 'the offline page must start the Elm verifier UI')
assert.ok(!/Debug\.todo|Compiled in DEV mode/.test(html), 'ship optimized Elm')
const readme = readFileSync('README.md','utf8')
const project = 'https://github.com/pmarreck/printable_binary'
assert.ok(readme.includes('[Printable-binary](' + project + ')'), 'README must link to the canonical printable-binary repository')
const linked = '<a href="' + project + '">printable-binary</a>'
const page = html.split('<body>')[1].split('<script')[0].toLowerCase()
assert.equal(page.split(linked).length - 1, 2, 'link the envelope and runtime mentions')
assert.ok(!page.replaceAll(linked, '').includes('printable-binary'), 'no unlinked mentions')
const key = readme.match(/^sigil-pubkey-v1 .+$/m)[0]
const original = readme.match(/^\{"data".+$/m)[0]
const message = readme.split('sigil verify license.sigil --pubkey demo.pub\n')[1].split('✓ verified')[0]
assert.equal(Buffer.byteLength(message), 156)
assert.ok(html.includes(message) && html.includes(key) && html.includes(original))
assert.equal(html.match(/id="frontmatter"/g)?.length,1)
assert.equal(JSON.parse(html.match(/id="frontmatter">(.+?)<\/script>/)[1]).kind, 'guide')
const wasm = Buffer.from(html.match(/id="wasm">(.+?)<\/script>/)[1], 'base64')
const mod = new WebAssembly.Module(wasm)
assert.deepEqual(WebAssembly.Module.imports(mod), [])
const kernel = new WebAssembly.Instance(mod).exports
assert.deepEqual(Object.keys(kernel).sort(), ['buffer','capacity','encode','inspect','memory','verify'])
const view = new Uint8Array(kernel.memory.buffer, kernel.buffer(), kernel.capacity())
// @big_o {"function":"check.verify","id":"fixture","n":"input bytes","work":"bytes supplied","model":"O(n)"}
function verify(text, pub = key) {
  const bytes = Buffer.from(text)
  view.set(bytes)
  view.set(Buffer.from(pub), bytes.length)
  return kernel.verify(bytes.length, Buffer.byteLength(pub))
}
assert.equal(verify(original), 1)
// The CLI classifies an edited, well-formed message differently from a
// broken envelope. A simulated result or an always-empty payload must fail.
for (const [input, expected] of [
  [original.replace('example', 'exa\r\n\u2002mple'), 0],
  [original.replace('peter', 'peteR'), 1],
  [original.replace('Ed25519', 'Ed25518'), 65],
  [JSON.stringify({...JSON.parse(original),sig:'abc'}), 65],
  ['{oops', 65]
]) {
  const native = spawnSync('sigil', ['verify', '-', '--pubkey', 'demo.pub'], {input})
  assert.equal(native.status, expected)
  const size = Buffer.byteLength(input)
  view.set(Buffer.from(input + key))
  const result = kernel.inspect(size, Buffer.byteLength(key))
  assert.equal(result, expected === 0 ? native.stdout.length : -expected)
  assert.deepEqual(Buffer.from(view.subarray(0, Math.max(0, result))), native.stdout)
}
assert.equal(kernel.inspect(0xffffffff, 1), -2)
assert.equal(verify(original.replace('peter', 'peter\r\n\t\u2003')), 1)
assert.equal(verify(original.replace('peter', 'peteR')), 0)
assert.equal(verify(original.replace('Ed25519', 'Ed25518')), 0)
assert.equal(verify(original, key.replace('rP','zP')), 0)
assert.equal(verify(''), 0)
assert.equal(kernel.verify(0xffffffff, 1), 0)
assert.equal(kernel.verify(1, 0xffffffff), 0)
assert.equal(kernel.encode(view.length + 1), -1)
view.set(Buffer.from(message))
assert.equal(Buffer.from(view.subarray(0,kernel.encode(156))).toString(), JSON.parse(original).data)
for(let n = 1; n <= 4096; n *= 2) {
  view.fill(97, 0, n)
  assert.equal(kernel.encode(n), n)
  assert.ok(view.subarray(0,n).every(b => b === 97))
  assert.equal(verify(original.replace('peter','a'.repeat(n))), 0)
}
assert.equal(verify(original), 1)
console.log('README verifier controls passed')
