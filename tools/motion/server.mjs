import { createServer } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
const file = name => new URL(name, import.meta.url)
const read = name => readFileSync(file(name), 'utf8')
const host = '127.0.0.1:4176'
const routes = new Map([
  ['/', ['index.html','text/html']], ['/lab.css',['lab.css','text/css']],
  ['/logo.png',['../../assets/icons/icon-128.png','image/png']],
  ['/geist.woff2',['../../assets/fonts/Geist-Regular.woff2','font/woff2']]
])
// Apply timing hooks only to the copy served to the preview.
function preview() {
  let source = read('../../content/content_script.js').split('const ui = new TabSwitcherUI();')[0]
  for (const [from,to] of [
    ['this.reveal(session), 120)', 'this.reveal(session), params.delay)'],
    ['}, 260);','}, params.exit + 20);'],
    ['mountNode.appendChild(root);','stage.appendChild(root);'],
    ['window.innerHeight','stage.clientHeight'],['window.innerWidth','stage.clientWidth'],
    ['style.textContent = buildStyles();','style.textContent = buildStyles() + timingCSS;'],
    ['this.focusEl.style.transform =', 'setSpeed(this.focusEl, immediate); this.focusEl.style.transform ='],
    ['if (shouldFocus && card)', 'if (!editing && shouldFocus && card)'],
    ['if (!this.shouldInterceptKeydown(e)) return;', 'if (e.target.matches?.("input,select")) return;']
  ]) {
    if (!source.includes(from)) throw Error('Preview hook missing: ' + from)
    source = source.replaceAll(from,to)
  }
  return source + '\n' + read('lab.js')
}
createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store')
  try {
    if (req.headers.host !== host) throw Error()
    if (req.url === '/save' && req.method === 'POST' && req.headers.origin === 'http://' + host) {
      let data = ''
      for await (const part of req) {data += part; if(data.length > 2048) throw Error()}
      const settings = JSON.parse(data)
      if(!Object.values(settings).every(v=>Number.isFinite(v)||['original','settle','smooth','linear','snappy'].includes(v))) throw Error()
      writeFileSync(file('saved-motion.json'),JSON.stringify(settings,null,2))
      return res.end('ok')
    }
    if (req.url === '/lab.js') {
      res.setHeader('Content-Type','text/javascript')
      return res.end(preview())
    }
    const [name,type] = routes.get(req.url)
    res.setHeader('Content-Type',type)
    res.end(readFileSync(file(name)))
  } catch { res.writeHead(404).end() }
}).listen(4176,'127.0.0.1',()=>console.log('http://'+host))
