// Takes the help center's screenshots (D-186), light and dark, into public/help, and notes their sizes in
// src/help/pictures.json. After a design change, run it again and look at every picture before committing it.
//
//   HELP_EMAIL=… HELP_PASSWORD=… node scripts/help-pictures.mjs [name…]
//
// It drives Chrome against the app on localhost:3100, signed in as an example person. They need a personal account and
// a business, both with event types and bookings. Never use a real person's account: everyone can see these.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { shots } from './help-pictures-list.mjs'

const APP = process.env.HELP_APP ?? 'http://localhost:3100'
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = new URL('../public/help/', import.meta.url).pathname.replaceAll('%20', ' ')
const SIZES = new URL('../src/help/pictures.json', import.meta.url).pathname.replaceAll('%20', ' ')
const { HELP_EMAIL: email, HELP_PASSWORD: password } = process.env
if (!/^http:\/\/localhost:/.test(APP) || !email?.endsWith('@example.com') || !password) throw new Error('Needs HELP_EMAIL (an example.com address) and HELP_PASSWORD, and the app on localhost')

const only = process.argv.slice(2)
const wanted = shots.filter((s) => !only.length || only.some((n) => s.name === n || (n.endsWith('*') && s.name.startsWith(n.slice(0, -1)))))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const dir = mkdtempSync(join(tmpdir(), 'help-pictures-'))
const port = 9400 + Math.floor(Math.random() * 400)
const chrome = spawn(CHROME, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' })

async function connect() {
  for (let i = 0; i < 60; i++) { try { return (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl } catch { await wait(200) } }
  throw new Error('Chrome didn’t start')
}

let failed = 0
try {
  const ws = new WebSocket(await connect())
  await new Promise((r) => { ws.onopen = r })
  let n = 0
  const waiting = new Map()
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)?.(d); waiting.delete(d.id) } }
  const raw = (method, params = {}, sessionId) => new Promise((r, j) => { const id = ++n; waiting.set(id, (d) => (d.error ? j(new Error(`${method}: ${d.error.message}`)) : r(d.result))); ws.send(JSON.stringify({ id, method, params, sessionId })) })
  const { targetId } = await raw('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true })
  const send = (method, params) => raw(method, params, sessionId)
  await send('Page.enable')
  const run = async (js) => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  // Helpers for the steps in the list: find something by its words, wait for it, press it, type in it.
  const helpers = `
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (f, what) => { for (let i = 0; i < 80; i++) { const v = f(); if (v) return v; await wait(150) } throw new Error('never came: ' + (what ?? f)) };
    const shown = (e) => e.getClientRects().length > 0;
    const says = (words, of = 'button, a, summary, [role=menuitem], label, h1, h2, h3, legend, p, li') => [...document.querySelectorAll(of)].filter((e) => shown(e) && (e.innerText.trim() === words || e.getAttribute('aria-label') === words)).at(0);
    const press = async (words, of = 'button, a, summary, [role=menuitem], label') => { const e = await until(() => says(words, of), words); e.scrollIntoView({ block: 'center' }); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })); e.click(); await wait(400); return e };
    const fill = (selector, value) => { const e = typeof selector === 'string' ? document.querySelector(selector) : selector; const p = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : e.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(e, value); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) };
    const card = (words) => [...document.querySelectorAll('[data-slot=card], details, section, article, li, form')].filter((e) => shown(e) && e.innerText.includes(words)).sort((a, b) => a.innerText.length - b.innerText.length)[0];
  `
  // React has to be ready before anything's pressed.
  const settled = () => run(`${helpers} await until(() => document.readyState === 'complete', 'the page'); await document.fonts.ready; await until(() => [...document.querySelectorAll('a, button')].some((e) => Object.keys(e).some((k) => k.startsWith('__react'))), 'React'); await until(() => !document.querySelector('.animate-pulse'), 'loading to finish'); await wait(300)`)
  const go = async (path) => { await send('Page.navigate', { url: `${APP}${path}` }); await wait(400); await settled() }
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })

  // The example person's own, so guests see ordinary working hours.
  await send('Emulation.setTimezoneOverride', { timezoneId: process.env.HELP_TIME_ZONE ?? 'Europe/London' })
  await size(960, 900)
  await go('/sign-in')
  await run(`${helpers} fill('input[name=email]', ${JSON.stringify(email)}); fill('input[name=password]', ${JSON.stringify(password)}); await press('Sign in', 'button'); await until(() => location.pathname.startsWith('/app'), 'signing in')`)
  await settled()
  const personalFirst = async (name) => {
    await size(960, 900)
    await go('/app')
    await run(`${helpers} const now = document.querySelector('aside button[aria-haspopup=menu]'); if (!now.innerText.includes(${JSON.stringify(name)})) { now.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })); const item = await until(() => [...document.querySelectorAll('[role=menuitem]')].find((e) => e.innerText.includes(${JSON.stringify(name)}))); item.click(); await until(() => document.querySelector('aside button[aria-haspopup=menu]')?.innerText.includes(${JSON.stringify(name)}), 'the other account') }`)
    await wait(500)
  }

  const sizes = JSON.parse(readFileSync(SIZES, 'utf8'))
  let account = ''
  for (const theme of ['light', 'dark']) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })
    await run(`localStorage.setItem('sf-theme', '${theme}')`)
    for (const shot of [...wanted].sort((a, b) => (a.as ?? '').localeCompare(b.as ?? ''))) {
      try {
        if (shot.as && shot.as !== account) { await personalFirst(shot.as); account = shot.as }
        await size(shot.width ?? 960, shot.height ?? 1000)
        await go(shot.path)
        if (shot.steps) await run(`${helpers} ${shot.steps}`)
        // The steps opened another page, where `then` goes on.
        if (shot.after) { let there = false; for (let i = 0; i < 60 && !there; i++) { await wait(200); there = (await run('return location.pathname').catch(() => '')).startsWith(shot.after) } if (!there) throw new Error(`never got to ${shot.after}, but ${await run('return location.href')}`); await settled(); await wait(400) }
        if (shot.then) await run(`${helpers} ${shot.then}`)
        if (shot.more) await run(`${helpers} ${shot.more}`)
        // What's only here because this isn't the real site, and anything still moving.
        await run(`document.querySelectorAll('nextjs-portal').forEach((e) => e.remove()); document.activeElement?.blur();
          // The bar with the save button would cover what's under it.
          document.querySelectorAll('main *').forEach((e) => { if (getComputedStyle(e).position === 'sticky') e.style.position = 'static' });
          const s = document.createElement('style'); s.textContent = '*{caret-color:transparent!important;animation:none!important;transition:none!important}'; document.head.append(s);
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode; const v = t.nodeValue.replaceAll('http://localhost:3100', 'https://www.schedulefa.st').replaceAll('localhost:3100', 'schedulefa.st').replaceAll('goal-', '').replace(/\\bada\\d+@/g, 'ada@'); if (v !== t.nodeValue) t.nodeValue = v }`)
        await wait(shot.pause ?? 250)
        const pad = shot.pad ?? 12
        const box = await run(`${helpers} const all = [${shot.clip}].flat().filter(Boolean); if (!all.length) throw new Error('nothing to show'); const r = all.map((e) => e.getBoundingClientRect()); const x = Math.min(...r.map((b) => b.left)) + scrollX, y = Math.min(...r.map((b) => b.top)) + scrollY; return { x, y, width: Math.max(...r.map((b) => b.right)) + scrollX - x, height: Math.max(...r.map((b) => b.bottom)) + scrollY - y, most: document.documentElement.scrollWidth }`)
        const x = Math.max(0, Math.floor(box.x - pad)), y = Math.max(0, Math.floor(box.y - pad))
        const clip = { x, y, width: Math.min(box.most - x, Math.ceil(box.width + 2 * pad)), height: Math.ceil(Math.min(box.height, shot.most ?? 720) + 2 * pad), scale: 1 }
        const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 78, clip, captureBeyondViewport: true })
        const file = Buffer.from(data, 'base64')
        writeFileSync(join(OUT, `${shot.name}${theme === 'dark' ? '-dark' : ''}.webp`), file)
        sizes[shot.name] = { width: clip.width, height: clip.height }
        console.log(`${shot.name} ${theme}: ${clip.width}×${clip.height}, ${Math.round(file.length / 1024)} KB`)
      } catch (e) { failed++; console.log(`${shot.name} ${theme} failed: ${e.message.split('\n')[0]}`) }
    }
  }
  writeFileSync(SIZES, `${JSON.stringify(Object.fromEntries(Object.entries(sizes).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`)
} catch (e) { failed++; console.log(e.message) } finally {
  chrome.kill()
  await wait(500)
  rmSync(dir, { recursive: true, force: true })
  process.exit(failed ? 1 : 0)
}
