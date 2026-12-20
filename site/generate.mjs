import {readFileSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {join} from 'node:path'

// @big_o {"function":"generate.read","id":"source_text","n":"file bytes","work":"bytes decoded","model":"O(n)"}
const read = path => readFileSync(path, 'utf8')
// @big_o {"function":"generate.escape","id":"escape_html","n":"source characters","work":"characters escaped","model":"O(n)"}
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const [out, wasm, pbLicense, elm] = process.argv.slice(2)
const md = read('README.md')
const lead = md.split('\n\n')[2].replaceAll('\n',' ')
const description = md.split('\n\n').find(p => p.startsWith('[Printable-binary]'))
const [, pbUrl, wire] = description.match(/^\[Printable-binary\]\((https:\/\/github\.com\/[\w.-]+\/[\w.-]+)\) (.+)$/s)
const envelope = md.match(/^\{"data".+$/m)[0]
const key = md.match(/^sigil-pubkey-v1 .+$/m)[0]
const example = md.split('```console\n')[1].split('\n```')[0]
const [command] = example.split('\n')
// The Nix sandbox is disposable. Only the two public strings from Markdown
// are written here. Run the actual CLI to verify the transcript and output.
writeFileSync('license.sigil',envelope+'\n',{flag:'wx'})
writeFileSync('demo.pub',key+'\n',{flag:'wx'})
const run = spawnSync('sigil',['verify','license.sigil','--pubkey','demo.pub'],{encoding:'utf8'})
assert.equal(run.status,0,run.stderr)
assert.equal(command,'$ sigil verify license.sigil --pubkey demo.pub')
assert.equal(command+'\n'+run.stdout+run.stderr.trimEnd(),example)
assert.match(run.stdout,/max_major = "1"/)

const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
<rect width="32" height="32" rx="8" fill="#00654c"/><path d="M7 16l6 6L25 10" fill="none" stroke="#c5f7da" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const rings = Array.from({length:24},(_,i) =>
  `<ellipse rx="92" ry="65" transform="rotate(${i*7.5})"/>`).join('')
const seal = `<g fill="none" stroke="currentColor"><g stroke-width="1.2">${rings}</g>
<circle r="59" stroke-width="2"/><circle r="51" stroke-dasharray="1 4" stroke-width="3"/>
<g stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
<path id="check" d="M-28 1l19 19 38-41"/><path id="cross" d="M-20-20l40 40m0-40l-40 40"/></g></g>`
writeFileSync('icon.svg',icon)
writeFileSync('preview.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<rect width="1200" height="630" fill="#132c40"/>
<g font-family="DejaVu Sans" fill="#c5f7da"><text x="80" y="150" font-size="52" font-weight="bold">Sigil</text>
<text x="80" y="310" font-size="76" fill="#fff">Change a byte.</text>
<text x="80" y="410" font-size="76">Check the seal.</text>
<text x="80" y="520" font-size="28" fill="#c3dbe8">Offline verification  /  Ed25519</text></g>
<g transform="translate(938 315) scale(2.05)">${seal.replace(/<path id="cross"[^>]+>/,'').replace('currentColor','#c5f7da')}</g></svg>`)
const repo = 'https://github.com/pmarreck/sigil'
// @big_o {"function":"generate.svg","id":"seal_asset","n":"SVG bytes","work":"bytes encoded","model":"O(n)"}
const svg = markup => 'data:image/svg+xml;base64,'+Buffer.from(markup).toString('base64')
// @big_o {"function":"generate.stamp","id":"seal_color","n":"SVG characters","work":"characters replaced","model":"O(n)"}
const stamp = (paths,color) => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-100 -100 200 200">${paths.replace('currentColor',color)}</svg>`)
const parts = {
  TITLE:'Sigil · Verify a signed message offline',
  ALT:'Sigil. Change a byte. Check the seal. A green verification seal.',
  REPO:repo, URL:'https://pmarreck.github.io/sigil/',
  META:JSON.stringify({schema:1,kind:'guide',title:'Sigil',language:'en',sources:[repo+'/blob/yolo/README.md']}).replaceAll('<','\\u003c'),
  LEAD:escape(lead).replaceAll('"','&quot;'),
  PBURL:pbUrl, WIRE:escape(wire).replaceAll('`','').replaceAll('**',''),
  KEY:escape(key), ENVELOPE:escape(envelope), MESSAGE:escape(run.stdout), CONSOLE:escape(example),
  GOOD:stamp(seal.replace(/<path id="cross"[^>]+>/,''),'#00654c'),
  BAD:stamp(seal.replace(/<path id="check"[^>]+>/,''),'#982e22'),
  MARK:svg(icon),
  LICENSE:escape(['LICENSE',pbLicense,'site/Zig-LICENSE',join(elm,'licenses.txt')].map(read).join('\n')),
  ELM:read(join(elm,'elm.js')).replace(/<\/script/gi,'<\\/script'),
  WASM:readFileSync(wasm).toString('base64'), SCRIPT:read('site/demo.js')
}
const html = read('site/page.html').replace(/@@([A-Z]+)@@/g,(_,k)=>{
  assert.ok(Object.hasOwn(parts,k),k)
  return parts[k]
})
assert.ok(!html.includes('@@'))
writeFileSync(join(out,'README.html'),html)
writeFileSync(join(out,'index.html'),html)
writeFileSync(join(out,'.nojekyll'),'')
