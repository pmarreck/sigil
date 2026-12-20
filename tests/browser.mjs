// Release check. Run from the repository root after nix build .#readme
// with --out-link .nix-out/readme. Optionally pass the published URL.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
fs.mkdirSync('.nix-out', { recursive: true })
const profile = fs.mkdtempSync(path.resolve('.nix-out/chromium-'))
const p = spawn(
  'chromium',
  [
    '--headless',
    '--disable-gpu',
    '--no-first-run',
    '--disable-background-networking',
    '--remote-debugging-pipe',
    '--user-data-dir=' + profile,
    'about:blank'
  ],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] }
)
let onLoad
const errors = []
let id = 0,
  buf = ''
const callbacks = new Map()
p.stdio[4].setEncoding('utf8').on('data', (data) => {
  buf += data
  while (buf.includes('\0')) {
    const j = buf.indexOf('\0'),
      msg = JSON.parse(buf.slice(0, j))
    buf = buf.slice(j + 1)
    if (msg.method === 'Runtime.exceptionThrown')
      errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text)
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args)
    if (msg.method === 'Page.loadEventFired') onLoad?.()
    if (callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg)
      callbacks.delete(msg.id)
    }
  }
})
const send = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const current = ++id
    callbacks.set(current, (m) => (m.error ? reject(Error(m.error.message)) : resolve(m.result)))
    p.stdio[3].write(JSON.stringify({ id: current, method, params, sessionId }) + '\0')
  })
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const dom = (m, a) => send(m, a, sessionId)
  const js = async (expression) => {
    const r = await dom('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
    return r.result.value
  }
  await dom('Page.enable')
  await dom('Runtime.enable')
  const url = process.argv[2] || pathToFileURL(path.resolve('.nix-out/readme/README.html')).href
  async function wait(expr) {
    for (let i = 0; i < 250; i++) {
      if (await js(expr)) return
      await js('new Promise(requestAnimationFrame)')
    }
    throw new Error('missing ' + expr + ' ' + (await js('document.body.innerText.slice(0,800)')))
  }
  const verify = (state) =>
    wait('document.getElementById("result")?.dataset.state===' + JSON.stringify(state))
  const click = (id) => js('document.getElementById(' + JSON.stringify(id) + ').click()')
  const value = () => js('document.getElementById("message").value')
  // @big_o {"function":"browser.enter","id":"text_fixture","n":"characters","work":"serialized characters","model":"O(n)"}
  const enter = (text) =>
    js(`(() => {
   const field = document.querySelector('#message')
   field.value = ${JSON.stringify(text)}
   field.dispatchEvent(new Event('input'))
 })()`)
  const key = async (name, code) => {
    for (const type of ['keyDown', 'keyUp'])
      await dom('Input.dispatchKeyEvent', {
        type,
        key: name,
        text: type === 'keyDown' && name === 'Enter' ? '\r' : '',
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code
      })
  }
  const navigate = async (target) => {
    const done = new Promise((resolve) => {
      onLoad = resolve
    })
    const nav = await dom('Page.navigate', { url: target })
    assert.equal(nav.errorText, undefined)
    await done
  }
  const reload = async () => {
    const done = new Promise((resolve) => {
      onLoad = resolve
    })
    await dom('Page.reload')
    await done
  }
  const fit = async (width, height) => {
    await dom('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 800
    })
    await dom('Emulation.setTouchEmulationEnabled', { enabled: width < 800 })
  }
  for (const [width, height] of [
    [3440, 1440],
    [1360, 900],
    [390, 844],
    [320, 800]
  ]) {
    await fit(width, height)
    await navigate(url + '?w=' + width)
    await verify('valid')
    assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'), true)
    assert.equal(await js('document.activeElement.id==="message"'), width >= 800)
    assert.equal(await js('document.querySelectorAll("#frontmatter").length'), 1)
    assert.equal(await js('JSON.parse(document.getElementById("frontmatter").textContent).kind'), 'guide')
    assert.equal(await js('document.querySelector("#count").textContent'), '156 bytes')
    assert.equal(
      await js('getComputedStyle(document.querySelector("#message")).caretColor!=="rgba(0, 0, 0, 0)"'),
      true
    )
    assert.deepEqual(
      await js(
        'Array.from(document.links).filter(a=>a.textContent.toLowerCase()==="printable-binary").map(a=>a.href)'
      ),
      Array(2).fill('https://github.com/pmarreck/printable_binary')
    )
    assert.equal(
      await js(
        'Array.from(document.querySelectorAll("a,button:enabled,summary,.toggle,input:enabled")).every(e=>getComputedStyle(e).cursor==="pointer")'
      ),
      true
    )
    if (width === 3440)
      assert.equal(
        await js(
          'document.querySelector("#cli").offsetLeft>document.querySelector("#wire").offsetLeft && document.querySelector("#wire").offsetLeft>document.querySelector("#demo").offsetLeft'
        ),
        true
      )
    fs.writeFileSync(
      path.join(profile, width + '.png'),
      Buffer.from((await dom('Page.captureScreenshot')).data, 'base64')
    )
    const original = await value()
    const wire = await js('document.querySelector("#envelope").textContent')
    await click('fold')
    await wait('document.querySelector("#envelope").textContent.includes("\\r\\n")')
    await verify('valid')
    await click('edit')
    await verify('invalid')
    assert.equal(await value(), original.replace('max_major = "1"', 'max_major = "2"'))
    assert.equal(await js('document.querySelector("#payload").textContent'), '')
    assert.ok(await js('document.querySelector(".work summary").textContent.endsWith("exit 1")'))
    if (width >= 800)
      await wait(
        'document.activeElement.value?.slice(document.activeElement.selectionStart,document.activeElement.selectionEnd)==="2"'
      )
    await click('reset')
    await verify('valid')
    assert.equal(await value(), original)
    assert.equal(await js('document.querySelector("#envelope").textContent'), wire)
    await click('switch')
    await wait('document.querySelector("#message").value.startsWith("{")')
    await enter('{oops')
    await verify('malformed')
    assert.ok(await js('document.querySelector(".work summary").textContent.endsWith("exit 65")'))
    await enter(wire.replace('peter', 'pe\t\nter'))
    await verify('valid')
    assert.equal(await js('document.querySelector("#payload").textContent'), original)
    await click('reset')
    await wait('document.querySelector("#message").value.startsWith("customer")')
    await verify('valid')
    await js('document.querySelector("nav a").click()')
    await wait('location.hash==="#wire"')
    await js('history.back()')
    await wait('!location.hash')
    await js('history.forward()')
    await wait('location.hash==="#wire"')
    await navigate(url + '?deep=' + width + '#wire')
    await verify('valid')
    await reload()
    await verify('valid')
    assert.equal(await js('location.hash'), '#wire')
    assert.notEqual(await js('document.activeElement.id'), 'message')
    await js('document.querySelector("#wire summary").focus()')
    await key('Enter', 13)
    await wait('document.querySelector("#wire details").open')
    await js('document.querySelector("footer + details summary").focus()')
    await key('Enter', 13)
    await wait('document.querySelector("footer + details").open')
    await key('Enter', 13)
    await wait('!document.querySelector("footer + details").open')
    if (width === 390) {
      await dom('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
      await wait('visualViewport.scale===2')
      assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'), true)
      await dom('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
      await wait('visualViewport.scale===1')
      const point = await js(
        '(()=>{const e=document.querySelector("footer + details summary");e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return {x:r.right-20,y:r.top+10}})()'
      )
      await dom('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await dom('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await wait('document.querySelector("footer + details").open')
    }
    console.log('Verified', width)
  }
  await fit(1280, 780)
  await navigate(url + '?offline=1#demo')
  await verify('valid')
  assert.notEqual(await js('document.activeElement.id'), 'message')
  await dom('Network.enable')
  await dom('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1
  })
  await js('document.querySelector("#message").select()')
  await dom('Input.insertText', { text: 'abc' })
  await key('ArrowLeft', 37)
  await dom('Input.insertText', { text: 'XY' })
  await verify('invalid')
  assert.equal(await value(), 'abXYc')
  await key('Backspace', 8)
  await key('Delete', 46)
  assert.equal(await value(), 'abX')
  await key('Home', 36)
  await key('ArrowRight', 39)
  await fit(620, 820)
  assert.equal(await js('document.activeElement.selectionStart'), 1)
  await dom('Input.insertText', { text: '🌊' })
  assert.equal(await value(), 'a🌊bX')
  await key('End', 35)
  await key('Enter', 13)
  await wait('document.querySelector("#count").textContent==="8 bytes"')
  await click('switch')
  await wait('document.querySelector("#message").value.startsWith("{")')
  await enter('broken')
  await verify('malformed')
  await click('switch')
  await verify('invalid')
  assert.equal(await value(), 'a🌊bX\n')
  await click('reset')
  await verify('valid')
  await enter('中'.repeat(1024))
  await verify('invalid')
  assert.equal(await js('document.querySelector("#count").textContent'), '3072 bytes')
  await click('reset')
  await verify('valid')
  // Scrolling to a real form selection must not move the page back to its top.
  await js('document.querySelector("#demo").scrollIntoView()')
  const [x, y, top] = await js(
    '(()=>{const r=document.querySelector("#message").getBoundingClientRect();return [r.left+15,r.top+23,scrollY]})()'
  )
  assert.ok(top > 0)
  await dom('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    buttons: 1,
    clickCount: 1
  })
  await dom('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 85, y, button: 'left', buttons: 1 })
  await dom('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: x + 85,
    y,
    button: 'left',
    clickCount: 1
  })
  assert.equal(await js('scrollY'), top)
  assert.ok(
    await js(
      'document.querySelector("#message").selectionEnd>document.querySelector("#message").selectionStart'
    )
  )
  await dom('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1
  })
  await fit(390, 844)
  await dom('Page.addScriptToEvaluateOnNewDocument', { source: 'window.WebAssembly=undefined' })
  await navigate(url + '?fallback=1#cli')
  await wait('document.getElementById("explanation")?.textContent.includes("unavailable")')
  assert.equal(
    await js(
      'document.getElementById("edit").disabled && document.getElementById("message").disabled && document.querySelector("#cli pre").textContent.includes("156 bytes")'
    ),
    true
  )
  await dom('Emulation.setScriptExecutionDisabled', { value: true })
  await navigate(url + '?nojs=1#cli')
  assert.equal(
    await js(
      'document.body.innerText.includes("156 bytes") && document.documentElement.scrollWidth<=innerWidth && document.getElementById("message").disabled'
    ),
    true
  )
  assert.deepEqual(errors, [])
  console.log('Verified offline editor and fallbacks. Screenshots in', profile)
} finally {
  await send('Browser.close')
}
