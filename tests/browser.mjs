import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const site = process.argv[2] ?? 'http://127.0.0.1:4177/'
const authSite = process.argv[3]
const lmsSite = process.argv[4]
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
].find(path => path && existsSync(path))
assert.ok(chrome, 'Chrome/Edge 실행 파일 위치를 CHROME_PATH로 지정해 주세요.')
const root = resolve(tmpdir())
const profile = await mkdtemp(join(root, 'todays-fit-test-'))
const browser = spawn(chrome, [
  '--headless=new', '--disable-background-networking', '--disable-sync', '--disable-component-update', '--disable-extensions',
  '--disable-gpu', '--disable-gpu-sandbox', '--disable-gpu-compositing', '--use-angle=swiftshader', '--no-sandbox',
  '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
browser.stderr.on('data', chunk => { if (process.env.QA_DEBUG) process.stderr.write(chunk) })
let socket

async function until(task, description) {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const value = await task()
      if (value) return value
    } catch (error) {
      if (!/Inspected target navigated|Execution context was destroyed|Cannot find default execution context/.test(error.message)) throw error
    }
    await delay(125)
  }
  throw new Error(`시간 초과 · ${description}`)
}

try {
  const port = await until(async () => {
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0] }
    catch { return '' }
  }, 'Chrome 디버깅 준비')
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const pending = new Map()
  const errors = []
  let legacyBackendRequests = 0
  let demoOrigin = null
  let delaySessionCheck = false
  const demoExternalRequests = []
  socket.addEventListener('close', event => {
    for (const { reject } of pending.values()) reject(new Error(`DevTools 연결 종료 (${event.code}: ${event.reason})`))
    pending.clear()
  })
  socket.addEventListener('error', event => {
    for (const { reject } of pending.values()) reject(new Error(event.message || 'DevTools 연결 오류'))
    pending.clear()
  })
  let id = 0
  socket.addEventListener('message', ({ data }) => {
    const response = JSON.parse(data)
    if (response.method === 'Fetch.requestPaused') {
      const { requestId } = response.params
      if (delaySessionCheck) {
        delaySessionCheck = false
        void call('Fetch.fulfillRequest', {
          requestId, responseCode: 503, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from(JSON.stringify({ error: '테스트 중 일시적인 학습 서버 연결 오류' })).toString('base64'),
        })
      } else void call('Fetch.continueRequest', { requestId })
      return
    }
    if (response.method === 'Network.requestWillBeSent') {
      const url = new URL(response.params.request.url)
      const { hostname: host } = url
      if (host === 'firestore.googleapis.com' || host === 'firebasestorage.googleapis.com' || host === 'storage.googleapis.com') legacyBackendRequests++
      if (demoOrigin && /^https?:$/.test(url.protocol) && url.origin !== demoOrigin) demoExternalRequests.push(url.origin)
    }
    if (response.method === 'Runtime.exceptionThrown') errors.push(response.params.exceptionDetails.exception?.description ?? response.params.exceptionDetails.text)
    if (response.method === 'Log.entryAdded' && response.params.entry.level === 'error') {
      errors.push(`${response.params.entry.text} ${response.params.entry.url ?? ''}`.trim())
    }
    if (response.method === 'Runtime.consoleAPICalled' && response.params.type === 'error') errors.push(...response.params.args.map(arg => arg.description ?? arg.value))
    if (!pending.has(response.id)) return
    const { resolve, reject } = pending.get(response.id)
    pending.delete(response.id)
    if (response.error) reject(new Error(response.error.message))
    else resolve(response.result)
  })
  function call(method, params = {}) {
    const requestId = ++id
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId)
        reject(new Error(`DevTools 응답 시간 초과 · ${method}`))
      }, 15000)
      pending.set(requestId, {
        resolve: result => { clearTimeout(timer); resolve(result) },
        reject: error => { clearTimeout(timer); reject(error) },
      })
      socket.send(JSON.stringify({ id: requestId, method, params }))
    })
  }
  async function page(fn, ...args) {
    const expression = `(${fn})(...${JSON.stringify(args)})`
    // Include the test call site if an asynchronous browser action times out.
    const context = new Error()
    const response = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }).catch(error => {
      context.message = error.message
      throw context
    })
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text)
    return response.result.value
  }
  const query = selector => page(selector => !!document.querySelector(selector), selector)
  const findText = text => page(text => document.querySelector('main')?.innerText.includes(text), text)
  const click = selector => page(selector => document.querySelector(selector).click(), selector)
  const action = name => click(`[data-action="${name}"]`)
  async function tap(selector, fraction = 0.5) {
    const target = await page((selector, fraction) => {
      const element = document.querySelector(selector)
      const rect = element.getBoundingClientRect()
      const x = Math.round(rect.left + rect.width * fraction)
      const y = Math.round(rect.top + rect.height / 2)
      return { x, y, hit: element.contains(document.elementFromPoint(x, y)) }
    }, selector, fraction)
    assert.ok(target.hit, `${selector}의 ${fraction} 지점 ${target.x}, ${target.y}에서 터치할 수 있어야 합니다.`)
    await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: target.x, y: target.y }] })
    await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  async function tapStep(route, fraction) {
    await page(async () => {
      if (getComputedStyle(document.querySelector('#steps')).position === 'static') {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await tap(`#steps a[href="#${route}"]`, fraction)
    await until(() => query(`main[data-route="${route}"]`), `하단 터치로 ${route} 이동`)
  }
  const fill = (selector, value) => page((selector, value) => {
    const input = document.querySelector(selector)
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, selector, value)
  const bind = (path, value) => page((path, value) => {
    const direct = [...document.querySelectorAll(`[data-path="${path}"]`)]
    if (direct.length) {
      const input = direct[0]
      if (input.type === 'radio' || input.type === 'checkbox') {
        const choice = direct.find(item => item.value === value)
        if (!choice) throw new Error(`선택지가 없습니다: ${path}`)
        if (!choice.checked) choice.click()
        return
      }
      if (input.tagName === 'SELECT' && ![...input.options].some(option => option.value === value))
        throw new Error(`선택지가 없습니다: ${path}`)
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return
    }
    const choices = [...document.querySelectorAll(`[data-multi-path="${path}"]`)]
    const input = choices.find(item => item.value === value)
    if (!input) throw new Error(`바인딩 입력을 찾을 수 없습니다: ${path}`)
    for (const item of choices) if (item !== input && item.checked) item.click()
    if (!input.checked) input.click()
  }, path, value)
  const get = selector => page(selector => document.querySelector(selector)?.value, selector)
  async function visit(hash) {
    await click(`nav a[href="#${hash}"]`)
    await until(() => query(`main[data-route="${hash}"]`), hash)
  }
  async function attach(selector, color = '#8c775d') {
    await page(async (selector, color) => {
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 80
      const context = canvas.getContext('2d')
      context.fillStyle = color
      context.fillRect(10, 10, 44, 60)
      const blob = await new Promise(resolve => canvas.toBlob(resolve))
      const data = new DataTransfer()
      data.items.add(new File([blob], 'student-sketch.png', { type: 'image/png' }))
      const input = document.querySelector(selector)
      input.files = data.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }, selector, color)
  }

  async function screenshot(name) {
    if (!process.env.QA_SCREENSHOTS) return
    if (process.env.QA_MASKED_ONLY === '1' && !/-(1440|390)$/.test(name)) return
    await page(async () => {
      document.querySelector('#status').classList.remove('visible')
      const finite = document.getAnimations().filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      await Promise.race([Promise.allSettled(finite.map(animation => animation.finished)), new Promise(resolve => setTimeout(resolve, 300))])
    })
    const { data } = await call('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(process.env.QA_SCREENSHOTS, `fit-${name}.png`), Buffer.from(data, 'base64'))
  }

  async function captureMasked(name, width, selector = 'main', secrets = []) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 920, deviceScaleFactor: 1, mobile: width === 390 })
    const redacted = await page((selector, secrets) => {
      document.querySelector(selector).scrollIntoView({ block: 'start' })
      const mask = value => secrets.reduce((text, secret) => secret ? text.replaceAll(secret, '████') : text, value)
        .replace(/\b(?:FD2-QA|FIT-Q[A-Z0-9-]+)\b|UI 학습자 [AB]/g, '████')
      const originals = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode
        const next = mask(node.nodeValue)
        if (next !== node.nodeValue) {
          originals.push([node, node.nodeValue])
          node.nodeValue = next
        }
      }
      for (const input of document.querySelectorAll('input')) {
        const next = mask(input.value)
        if (input.type === 'text' && next !== input.value) {
          originals.push([input, input.value])
          input.value = next
        }
      }
      window.qaScreenshotOriginals = originals
      return originals.length
    }, selector, secrets)
    try {
      await screenshot(name + '-' + width)
    } finally {
      if (redacted) await page(() => {
        for (const [node, value] of window.qaScreenshotOriginals) {
          if (node.nodeType === Node.TEXT_NODE) node.nodeValue = value
          else node.value = value
        }
      })
      await call('Emulation.clearDeviceMetricsOverride')
    }
  }

  await call('Runtime.enable')
  await call('Page.enable')
  await call('Log.enable')
  await call('Network.enable')
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: "window.confirm=()=>true;if(location.protocol==='http:'&&!sessionStorage.qaSeeded){sessionStorage.qaSeeded='1';localStorage.setItem('legacy-fixture','preserved')}",
  })
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (new URLSearchParams(location.search).get('demo') === '1') {
      const getItem = Storage.prototype.getItem;
      const setItem = Storage.prototype.setItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'todaysFitProjects.v1') throw new Error('데모의 실습 기록 읽기 금지');
        return getItem.call(this, key);
      };
      Storage.prototype.setItem = function (key, value) {
        if (key === 'todaysFitProjects.v1') throw new Error('데모의 실습 기록 쓰기 금지');
        return setItem.call(this, key, value);
      };
      IDBFactory.prototype.open = function () { throw new Error('데모의 IndexedDB 접근 금지'); };
    }`,
  })
  await call('Page.navigate', { url: site })
  await until(() => query('.hero'), '메인 화면')
  await until(() => page(() => document.querySelector('.editorial-photo')?.naturalWidth > 0), '홈 화보 로딩')
  if (process.env.QA_SCREENSHOTS) {
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 920, deviceScaleFactor: 1, mobile: false })
    await screenshot('home')
  }
  assert.equal(await page(() => document.querySelectorAll('nav a').length), 9)
  assert.ok(await query('#auth[hidden]'))
  await call('Page.bringToFront')
  await page(() => document.querySelector('.skip').focus())
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await until(() => page(() => document.activeElement.matches('.brand')), 'Tab으로 건너뛰기 링크에서 로고로 이동')
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  assert.ok(await page(() => parseFloat(getComputedStyle(document.querySelector('.hero')).animationDuration) < 0.01))
  await call('Emulation.setEmulatedMedia', { features: [] })
  await action('guide')
  assert.ok(await findText('3차시 프로젝트'))
  await action('continue')
  await until(() => query('main[data-route="brief"]'), '이전 학습 이어하기')
  assert.equal(await page(() => document.querySelectorAll('.scenario-card').length), 3)
  await action('select-scenario:interview')
  assert.ok(await query('[data-action="select-scenario:interview"][aria-pressed="true"]'))
  assert.equal(await page(() => JSON.parse(localStorage.getItem('todaysFitProjects.v1')).active.conditions.purpose), '면접')
  await action('select-scenario:field-trip')
  assert.equal(await page(() => JSON.parse(localStorage.getItem('todaysFitProjects.v1')).active.conditions.activity), '장시간 이동')
  await action('select-scenario:presentation')
  assert.ok(await query('[data-action="select-scenario:presentation"][aria-pressed="true"]'))
  const demand = '[data-multi-path="brief.impression"]'
  for (const value of ['전문성', '활동성', '심미성', '편안함']) await click(demand + '[value="' + value + '"]')
  assert.equal(await page(selector => document.querySelectorAll(selector + ':checked').length, demand), 3)
  await click(demand + '[value="전문성"]')
  assert.equal(await page(selector => document.querySelectorAll(selector + ':checked').length, demand), 2)
  await action('save-brief')
  assert.equal(await page(() => document.querySelector('#percent').textContent), '0%')
  if (process.env.QA_SCREENSHOTS) await screenshot('brief')
  await bind('learner.code', 'FD2-QA')
  for (const [key, input] of Object.entries({
    impression: '단정함', problem: '작품·포트폴리오 운반', presentation: '전문적인 인상',
    movement: '보폭과 하의 길이', designProblem: '발표 인상과 이동성의 균형',
  })) await bind(`brief.${key}`, input)
  await action('save-brief')

  await visit('recommendation')
  assert.equal(await query('[data-action="generate"]'), false)
  await visit('first-fit')
  for (const [key, value] of Object.entries({
    top: '기본 셔츠', bottom: '스트레이트 슬랙스', outer: '테일러드 재킷', shoes: '로퍼', accessory: '없음',
    silhouette: 'I라인', reason: '전문적인 인상',
  })) await bind(`firstFit.${key}`, value)
  await bind('firstFit.prediction', '밑단을 조금 올린다.')
  await bind('firstFit.predictionReason', '걸을 때 신발에 걸리지 않게 한다.')
  await attach('#first-image')
  await until(() => query('img[src^="blob:"]'), '첫 코디 이미지 저장')
  await action('save-first-fit')
  await visit('recommendation')
  await action('generate')
  const looks = () => page(() => Array.from(document.querySelectorAll('.look'), card => card.innerText))
  const result = await looks()
  assert.equal(result.length, 3)
  assert.equal(await page(() => document.querySelectorAll('.look .palette-chip').length), 6)
  if (process.env.QA_SCREENSHOTS) {
    await page(() => document.querySelector('.look-grid').scrollIntoView({ block: 'start' }))
    await screenshot('looks')
  }
  await action('generate')
  assert.deepEqual(await looks(), result)
  await visit('first-fit')
  await bind('firstFit.prediction', '추천을 본 후에 수정한 문장')
  console.log('통과 · HOME, 의뢰 분석, 사전 예측 제한, 첨부, 동일 조건 추천 3개')

  await visit('lab')
  assert.ok(await findText('밑단을 조금 올린다.'))
  assert.equal(await findText('추천을 본 후에 수정한 문장'), false)
  assert.equal(await get('[data-path="lab.a.walkMinutes"]'), '10')
  assert.equal(await get('[data-path="lab.b.walkMinutes"]'), '60')
  assert.equal(await page(() => document.querySelectorAll('.conditions select:not(:disabled)').length), 0)
  assert.equal(await page(() => document.querySelectorAll('.lab-common dd').length), 5)
  const changes = () => page(() => [...document.querySelectorAll('#lab-results tbody .changed th')].map(el => el.innerText))
  assert.deepEqual(await changes(), ['하의'])
  assert.ok(await findText('테일러드 재킷'))
  assert.ok(await findText('낮은 굽의 로퍼'))
  assert.ok(await findText('신발 윗선보다 조금 짧은'))
  assert.ok(await findText('변화 요소'))
  assert.ok(await findText('유지 요소'))
  assert.equal(await page(() => document.querySelectorAll('#lab-results .comparison-status').length), 8)
  if (process.env.QA_SCREENSHOTS) {
    await page(() => document.querySelector('.conditions').scrollIntoView({ block: 'start' }))
    await screenshot('lab')
  }
  await action('copy-a')
  assert.equal(await get('[data-path="lab.b.walkMinutes"]'), '10')
  await bind('lab.b.walkMinutes', '60')
  assert.equal(await page(() => document.querySelector('.condition-b output').textContent), '60분')
  await click('[data-path="lab.unlocked"]')
  await bind('lab.b.weather', '비 오는 날')
  assert.ok(await findText('걷는 시간 외 조건이 달라졌습니다(날씨)'))
  await click('[data-path="lab.unlocked"]')
  assert.equal(await query('.warning'), false)
  assert.equal(await query('[data-path="lab.b.weather"]'), false)
  await bind('lab.a.walkMinutes', '15')
  await bind('lab.b.walkMinutes', '70')
  await action('reset-lab')
  assert.equal(await get('[data-path="lab.a.walkMinutes"]'), '10')
  assert.equal(await get('[data-path="lab.b.walkMinutes"]'), '60')
  await bind('lab.selectedLook', '2')
  assert.ok(await findText('LOOK 03 · CREATIVE POINT'))
  await bind('lab.selectedLook', '0')
  await bind('lab.observation', '걷기 조건과 밑단 위치 확인')
  await bind('lab.changedDetail', '하의')
  await bind('lab.maintainedDetail', '겉옷')
  await bind('lab.expectedEffect', 'A가 적합')
  await bind('lab.needsTest', '계단에서 밑단 간섭을 확인한다.')
  await bind('lab.interpretation', '걷는 시간이 길어져 밑단 위치가 달라졌다.')
  await action('save-lab')
  assert.equal(await page(() => {
    const record = JSON.parse(localStorage.getItem('todaysFitProjects.v1')).active.lab.history[0]
    return record.a.weather === record.b.weather &&
      record.prediction.prediction === '밑단을 조금 올린다.' &&
      record.observation.observation === '걷기 조건과 밑단 위치 확인' &&
      record.interpretation.interpretation === '걷는 시간이 길어져 밑단 위치가 달라졌다.' &&
      record.comparison.b.reason.includes('60분')
  }), true)
  await bind('lab.b.walkMinutes', '85')
  await bind('lab.expectedEffect', 'B가 적합')
  await visit('board')
  assert.ok(await findText('마지막 저장 실험'))
  assert.equal(await findText('B가 적합'), false)
  assert.equal(await findText('85분'), false)
  await action('save-board')
  assert.ok(await query('#board-checklist'))
  assert.ok(await page(() => document.querySelector('#status').textContent.includes('초안')))
  await visit('lab')
  await click('[data-path="lab.unlocked"]')
  await bind('lab.b.weather', '비 오는 날')
  assert.ok(await query('.warning'))
  await action('save-lab')
  assert.ok(await findText('탐색 기록'))
  await page(() => { window.beforeLabReload = true })
  await call('Page.reload')
  await until(() => page(() => !window.beforeLabReload && !!document.querySelector('main[data-route="lab"] details')), '저장된 비교 이력 복원')
  await until(async () => {
    await page(() => { for (const detail of document.querySelectorAll('main details')) detail.open = true })
    return findText('저장 당시 규칙 버전')
  }, '저장 당시 규칙 버전 확인')
  assert.ok(await findText('걷는 시간이 길어져 밑단 위치가 달라졌다.'))
  await visit('board')
  assert.ok(await findText('마지막 통제 실험'))
  assert.equal(await findText('85분'), false)
  assert.ok(await query('details'))
  console.log('통과 · A/B 기본값, 변수 잠금과 경고, 복제, 동일 룩, 변화 및 유지, 실험 이력')

  await visit('studio')
  await fill('[name="title"]', '짧은 CLO 재킷')
  await fill('[name="type"]', '겉옷')
  await click('[name="permission"]')
  await page(() => {
    const data = new DataTransfer()
    data.items.add(new File(['invalid'], 'invalid.txt', { type: 'text/plain' }))
    document.querySelector('#work-form input[type="file"]').files = data.files
  })
  await click('#work-form [type="submit"]')
  await until(() => page(() => document.querySelector('#status').textContent.includes('JPG, PNG, WebP')), '지원하지 않는 이미지 형식 안내')
  await attach('#work-form input[type="file"]')
  await click('#work-form [type="submit"]')
  await until(() => query('.library img[src^="blob:"]'), '자작 작품 등록')
  await page(() => {
    const control = document.querySelector('[data-path="studio.selectedWorkId"]')
    control.selectedIndex = 1
    control.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await action('replace')
  assert.deepEqual(await page(() => [...document.querySelectorAll('.composition .changed > strong')].map(el => el.innerText)), ['겉옷'])
  assert.ok(await query('.work-card .work-media img[src^="blob:"]'))
  await attach('#redesign-image')
  await until(() => query('#outfits img[alt*="수정 후"][src^="blob:"]'), '수정 후 도식 저장')
  if (process.env.QA_SCREENSHOTS) {
    await page(() => document.querySelector('#outfits').scrollIntoView({ block: 'start' }))
    await screenshot('studio')
  }
  await bind('studio.replacedItem', '겉옷')
  await bind('studio.replaceReason', '짧은 기장으로 상하 비율을 조절한다.')
  await bind('studio.clientConnection', '재킷의 인상은 유지하고 이동을 검토한다.')
  await bind('studio.maintainedReason', '신발')
  await bind('studio.colorChange', '포인트 컬러')
  await bind('studio.silhouetteChange', 'I라인')
  await bind('studio.proportionChange', '의복 길이')
  await action('save-studio')

  await visit('review')
  await click('[data-path="review.decision"][value="수정"]')
  await bind('review.decisionReason', '재킷을 내 작품으로 바꾸었다.')
  await bind('review.peerGood', '색의 연결이 좋다.')
  await bind('review.peerConsider', '가방 무게를 확인하면 좋겠다.')
  await bind('review.peerQuestion', '작품을 들 때 팔이 올라가나요?')
  await bind('review.applyFeedback', '일부 반영')
  await bind('review.feedbackReason', '배색을 유지하되 활동성을 확인한다.')
  await bind('review.finalReflection', '실제 걸어 보고 밑단을 조정한다.')
  await action('save-review')
  assert.ok(await findText('걷기 조건과 밑단 위치 확인'))
  await visit('board')
  assert.ok(await findText('짧은 CLO 재킷'))
  assert.ok(await findText('색의 연결이 좋다.'))
  await action('save-board')
  assert.equal(await query('#board-checklist'), false)
  await screenshot('board')
  assert.equal(await page(() => document.querySelector('#percent').textContent), '100%')
  await page(() => { window.print = () => { window.qaPrinted = true } })
  await action('print')
  await until(() => query('.print-options-dialog[open]'), '인쇄 옵션')
  await click('.print-options-dialog button[value="print"]')
  await until(() => page(() => window.qaPrinted), '인쇄 버튼')
  if (process.env.QA_DEBUG) {
    await call('Emulation.setEmulatedMedia', { media: 'print' })
    await call('Emulation.setDeviceMetricsOverride', { width: 1062, height: 733, deviceScaleFactor: 1, mobile: false })
    console.log(await page(() => [...document.querySelectorAll('.print-page, .print-page--portfolio > *, .print-design-card, .print-redesign-section, .print-process-grid > .print-section, .print-experiment')].map(el => [el.className, el.offsetHeight, el.scrollHeight, el.offsetWidth])))
  }
  const pdf = await call('Page.printToPDF', { preferCSSPageSize: true, printBackground: false })
  if (process.env.QA_PDF) await writeFile(process.env.QA_PDF, Buffer.from(pdf.data, 'base64'))
  const pdfText = Buffer.from(pdf.data, 'base64').toString('latin1')
  assert.match(pdfText, /^%PDF-/)
  assert.match(pdfText, /\/MediaBox\s*\[0 0 84[0-9](?:\.\d+)? 59[0-9](?:\.\d+)?\]/)
  const pageCount = (pdfText.match(/\/Type\s*\/Page\b/g) ?? []).length
  assert.ok(pageCount >= 2, '전체 출력은 디자인 포트폴리오와 학습 과정을 분리해야 합니다.')
  console.log(`통과 · 작품 등록, 선택 품목 교체, 수정 도식, 판단 및 피드백, A4 가로 PDF ${pageCount}장`)
  await page(() => window.dispatchEvent(new Event('afterprint')))

  if (process.env.FIT_QA_ARTIFACTS) {
    const directory = resolve(process.env.FIT_QA_ARTIFACTS)
    await mkdir(directory, { recursive: true })
    const assessment = JSON.parse(await readFile(join(directory, 'assessment-fixture.json'), 'utf8'))
    let fullPageCount
    for (const [name, option, long, variant] of [
      ['01-portfolio', 'portfolio', false], ['02-full', 'full', false],
      ['03-full-assessment', 'full-assessment', false],
      ['04-realistic-portfolio', 'portfolio', false, 'realistic'], ['05-realistic-full', 'full', false, 'realistic'],
      ['06-realistic-assessment', 'full-assessment', false, 'realistic'], ['07-pagination-stress', 'full-assessment', true, 'stress'],
      ['edge-cases/long-record', 'full', true], ['edge-cases/no-image-private', 'full', false, 'private'],
      ['edge-cases/realistic-no-image-private', 'full', false, 'realistic-private'],
    ]) {
      const classroom = variant === 'realistic' || variant === 'realistic-private'
      const noImages = variant === 'private' || variant === 'realistic-private'
      const aspect = { '04-realistic-portfolio': [180, 270], '05-realistic-full': [300, 180], '06-realistic-assessment': [220, 220] }[name]
      const sampleData = await page(async (assessment, long, variant, aspect, classroom, noImages) => {
        const { createDemoSession } = await import('/src/demo.js')
        const { printPortfolio } = await import('/src/printPortfolio.js')
        const { saveLabSnapshot } = await import('/src/fitLab.js')
        const demo = createDemoSession()
        const project = demo.workspace.active
        project.learner = { code: 'FIT-QA-001', alias: '가상 학생' }
        project.savedPrediction = { prediction: project.firstFit.prediction, predictionReason: project.firstFit.predictionReason }
        project.recommendationGenerated = true
        project.recommendedConditions = { ...project.conditions }
        project.studio.replacements = { outer: project.studio.works[0].id }
        project.studio.replaceReason = '발표용 어깨선을 살리고 재킷 기장을 줄였다.'
        if (!long) {
          Object.assign(project.brief, { impression: '단정한 발표복', problem: '작품을 들고 이동', presentation: '어깨선 정리', movement: '밑단 간섭 방지', designProblem: '발표와 이동의 균형' })
          Object.assign(project.firstFit, { reason: '낮은 굽과 정돈된 어깨선', prediction: '밑단을 줄인다.', predictionReason: '보폭을 확보한다.' })
          project.savedPrediction = { prediction: project.firstFit.prediction, predictionReason: project.firstFit.predictionReason }
          Object.assign(project.lab, { observation: '하의 기장이 달라졌다.', interpretation: '걷는 시간을 고려했다.', needsTest: '계단에서 확인한다.' })
          Object.assign(project.studio.works[0], { title: 'CLO 쇼트 재킷', silhouette: '허리 길이', feature: '짧은 밑단' })
          Object.assign(project.studio, { maintainedReason: '셔츠와 로퍼 유지', silhouetteChange: '어깨선을 유지', proportionChange: '재킷 기장을 단축', clientConnection: '발표 시 격식을 유지' })
          Object.assign(project.review, {
            decisionReason: '상체 비례를 조정했다.', consideredCondition: '작품 운반', modifiedDetail: '쇼트 재킷으로 교체',
            expectedEffect: '밑단 간섭 감소', needsTest: '팔을 드는 자세', peerGood: '상하 비례가 좋다.',
            peerConsider: '소매 여유 확인', peerQuestion: '계단에서도 편한가?', feedbackReason: '운반 자세도 확인한다.',
            finalReflection: '추천안을 동작으로 검증하겠다.',
          })
        }
        const longLines = (label, count) => Array.from({ length: count }, (_, i) => `${label} ${String(i + 1).padStart(2, '0')} 보행 중 여유를 확인한다.`).join('\n')
        const observation = project.lab.observation
        project.lab.history = Array.from({ length: variant === 'stress' ? 8 : long ? 4 : classroom ? 3 : 1 }, (_, index) => {
          project.lab.observation = variant === 'stress' && index === 2 ? longLines('실험 관찰', 50) : observation
          const record = saveLabSnapshot(project, new Date(Date.UTC(2026, 11, 4, index)).toISOString())
          project.lab.observation = observation
          return record
        })
        if (long) project.review.finalReflection = ('작품을 운반할 때 팔을 올려 소매와 밑단의 여유를 확인한다.\n').repeat(24) + '장문 기록 끝'
        const feedback = []
        if (classroom) {
          const { realisticPrintRecord } = await import('/tests/printRecords.mjs')
          const record = realisticPrintRecord()
          for (const [value, min, max] of [
            ...Object.values(record.brief).map(value => [value, 100, 200]),
            ...[record.revision, record.teacher, record.response, record.reflection].map(value => [value, 300, 500]),
            ...record.rationales.map(value => [value, 200, 300]), [record.finalFeedback, 450, 550],
          ]) if (value.length < min || value.length > max) throw new Error(`수업 기록 테스트 분량 ${value.length}자 (${min}~${max})`)
          Object.assign(project.brief, record.brief)
          project.studio.replaceReason = record.revision
          project.review.finalReflection = record.reflection
          feedback.push({ title: '리허설 확인', feedbackType: '교사', feedbackText: record.teacher,
            response: { insight: '수정별 근거를 구분해야 한다.', adoption: '반영', change: '팬츠와 재킷을 따로 비교했다.', reason: record.response } })
          assessment.entries.forEach((entry, index) => { entry.rationale = record.rationales[index] })
          assessment.finalFeedback = record.finalFeedback
        }
        if (noImages) {
          project.firstFit.imageId = project.studio.imageId = project.studio.works[0].imageId = ''
          assessment = { ...assessment, published: false, finalFeedback: '비공개 확인 문장' }
        }
        if (variant === 'stress') {
          project.brief.problem = longLines('의뢰 조건', 60)
          project.studio.replaceReason = longLines('재설계 근거', 58)
          project.review.needsTest = `CLO-PATTERN-${'REVISION'.repeat(65)}\n#A1978A`
          feedback.push(
            { title: '착용 점검', feedbackType: '교사', feedbackText: '계단에서 다시 확인한다.\n보폭을 비교한다.',
              response: { adoption: '반영', reason: '계단 동작에서 밑단이 걸렸기 때문이다.' } },
            { title: '교사 장문 기록', feedbackType: '교사', feedbackText: longLines('교사 피드백', 65),
              response: { adoption: '반영', reason: longLines('반영 이유', 65) } },
          )
          assessment.entries[0].rationale = longLines('평가 근거', 85)
          assessment.finalFeedback = longLines('공개 최종 피드백', 65)
        }
        if (aspect) {
          const imageId = project.studio.works[0].imageId
          const source = await (await demo.getImage(imageId)).text()
          const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement
          svg.setAttribute('width', aspect[0])
          svg.setAttribute('height', aspect[1])
          await demo.putImage(imageId, new Blob([svg.outerHTML], { type: 'image/svg+xml' }))
        }
        window.qaPrinted = false
        const badge = Object.assign(document.createElement('div'), { id: 'qa-netlify-badge', textContent: 'Powered by Netlify' })
        document.body.append(badge)
        void printPortfolio({
          project, context: { ...project.learner, studentCode: project.learner.code, className: '가상 학급', projectTitle: '작품전 발표 의복',
            submissionVersion: 1, submittedAt: '2026-12-04T15:01:02Z', status: 'completed', assessment, feedback },
          async hydrate(root) {
            await Promise.all(Array.from(root.querySelectorAll('img[data-image]'), async img => {
              img.src = img.dataset.printUrl = URL.createObjectURL(await demo.getImage(img.dataset.image))
              img.hidden = false
            }))
          },
        })
        return { project, feedback, assessment }
      }, assessment, long, variant, aspect, classroom, noImages)
      if (noImages) assert.equal(await page(() => document.querySelector('[value="full-assessment"]').disabled), true)
      await click(`.print-options-dialog input[value="${option}"]`)
      await click('.print-options-dialog button[value="print"]')
      await until(() => page(() => window.qaPrinted), name)
      await call('Emulation.setEmulatedMedia', { media: 'print' })
      const evidence = await page(() => {
        const root = document.querySelector('.fit-print-root')
        const work = root.querySelector('.print-work img')
        const designs = [...root.querySelectorAll('.print-design-visual .print-image')].map(box => {
          const image = box.firstElementChild
          return { width: box.offsetWidth, height: box.offsetHeight, fit: getComputedStyle(image).objectFit }
        })
        return {
          badge: getComputedStyle(document.querySelector('#qa-netlify-badge')).display,
          app: getComputedStyle(document.querySelector('.shell')).display,
          designs, images: [...root.querySelectorAll('img')].map(img => img.naturalWidth),
          work: work && { size: [work.naturalWidth, work.naturalHeight], height: work.parentElement.offsetHeight, fit: getComputedStyle(work).objectFit },
          process: root.querySelectorAll('.print-process-grid .print-section, .print-process-summary .print-section').length,
          experiments: root.querySelectorAll('.print-experiment').length,
          assessment: [...root.querySelectorAll('.print-assessment-score strong')].map(cell => cell.textContent),
          score: [...root.querySelectorAll('.print-assessment-table tbody tr')].map(row => row.cells[1].textContent),
          longText: root.textContent.includes('장문 기록 끝'),
          title: document.title,
          imageFallbacks: [...root.querySelectorAll('.print-image--empty')].filter(box => box.textContent.includes('등록된 이미지 없음')).length,
          privateText: root.textContent.includes('비공개 확인 문장'),
          changeRows: root.querySelectorAll('tr.changed').length,
          feedback: root.querySelectorAll('.print-feedback').length,
          reflection: root.querySelectorAll('.print-page--reflection > section:last-child h2').length,
          continuation: [...root.querySelectorAll('.print-continuation thead, .print-continuation-heading')].map(header => header.textContent.trim()),
        }
      })
      assert.equal(evidence.badge, 'none')
      assert.equal(evidence.app, 'none')
      assert.ok(evidence.images.every(width => width > 0))
      if (!noImages) {
        assert.deepEqual(evidence.designs[0], evidence.designs[1])
        assert.equal(evidence.designs[1].fit, 'contain')
        assert.equal(evidence.work.height, Math.round(45 * 96 / 25.4))
        assert.equal(evidence.work.fit, 'contain')
        if (aspect) assert.deepEqual(evidence.work.size, aspect)
      }
      assert.equal(evidence.process, option === 'portfolio' ? 0 : 6)
      assert.equal(evidence.experiments, option === 'portfolio' ? 0 : variant === 'stress' ? 8 : long ? 4 : classroom ? 3 : 1)
      assert.equal(evidence.changeRows > 0, option !== 'portfolio')
      assert.deepEqual(evidence.assessment, option === 'full-assessment' ? ['15 / 16', '93.75%'] : [])
      if (option === 'full-assessment') assert.deepEqual(evidence.score, ['4', '4', '4', '3'])
      assert.equal(evidence.longText, long)
      const type = { portfolio: 'PORTFOLIO', full: 'LEARNING_PROCESS', 'full-assessment': 'ASSESSMENT' }[option]
      assert.match(evidence.title, new RegExp(`^TODAYS_FIT_FIT-QA-001_v1_\\d{8}_${type}$`))
      assert.equal(evidence.privateText, false)
      assert.equal(evidence.feedback, option === 'portfolio' ? 0 : variant === 'stress' ? 2 : classroom ? 1 : 0)
      assert.equal(evidence.reflection, option === 'portfolio' ? 0 : 1)
      if (variant === 'stress') {
        for (const title of [
          '자작 의상 재설계 — 수정 근거', '의뢰 조건 분석', 'A/B 비교 실험 — 실험 3',
          '교사 피드백', '학생 피드백 반영 이유', '교사 평가 결과 —', '교사 최종 피드백',
        ]) assert.ok(evidence.continuation.some(header => header.includes(title) && header.includes('(계속)')), title)
      }
      if (noImages) {
        assert.deepEqual(evidence.images, [])
        assert.equal(evidence.imageFallbacks, 3)
      }
      const sample = await call('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
      const bytes = Buffer.from(sample.data, 'base64')
      const sampleText = bytes.toString('latin1')
      assert.match(sampleText, /\/MediaBox\s*\[0 0 84[0-9](?:\.\d+)? 59[0-9](?:\.\d+)?\]/)
      const pages = (sampleText.match(/\/Type\s*\/Page\b/g) ?? []).length
      if (option === 'portfolio' && !variant) assert.equal(pages, 1)
      if (option === 'full' && !long && !variant) {
        assert.equal(pages, 3)
        fullPageCount = pages
      }
      if (option === 'full-assessment' && !variant) assert.equal(pages, fullPageCount + 1)
      if (long) assert.ok(pages > fullPageCount)
      await mkdir(dirname(join(directory, name)), { recursive: true })
      await writeFile(join(directory, name + '.pdf'), bytes)
      if (classroom || variant === 'stress')
        await writeFile(join(directory, name + '.json'), JSON.stringify(sampleData, null, 2), 'utf8')
      console.log('PDF', name, pages, JSON.stringify(evidence))
      await call('Emulation.setEmulatedMedia', { media: '' })
      await page(() => { window.dispatchEvent(new Event('afterprint')); document.querySelector('#qa-netlify-badge').remove() })
    }
  }

  await page(() => { window.beforeBoardReload = true })
  await call('Page.reload')
  await until(() => page(() => !window.beforeBoardReload && !!document.querySelector('main[data-route="board"] .style-board img[src^="blob:"]')), '새로고침 후 보드 복원')
  assert.ok(await findText('색의 연결이 좋다.'))
  await visit('teacher')
  assert.ok(await findText('FD2-QA'), await page(() => document.querySelector('main')?.innerText))
  await fill('[name="inquiry.level"]', '목표 충족')
  await fill('[name="inquiry.feedback"]', '조건을 통제한 근거가 분명합니다.')
  await click('#teacher-form button')
  await visit('board')
  await action('new-project')
  await until(() => query('main[data-route="brief"]'), '새 프로젝트')
  await visit('teacher')
  await page(() => {
    const control = document.querySelector('#teacher-record')
    control.selectedIndex = 1
    control.dispatchEvent(new Event('change', { bubbles: true }))
  })
  assert.ok(await findText('FD2-QA'))
  assert.equal(await get('[name="inquiry.level"]'), '목표 충족')
  assert.equal(await page(() => localStorage.getItem('legacy-fixture')), 'preserved')
  await action('restore-project')
  await until(() => query('main[data-route="board"]'), '선택 기록 불러오기')
  assert.ok(await findText('색의 연결이 좋다.'))

  for (const width of [320, 360, 375, 390, 414, 768, 834, 1024]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true })
    for (const hash of ['home', 'brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'teacher', 'board']) {
      await click('#menu')
      assert.equal(await page(() => document.querySelector('#menu').getAttribute('aria-expanded')), 'true')
      await visit(hash)
      assert.equal(await page(() => document.querySelector('#menu').getAttribute('aria-expanded')), 'false')
      assert.ok(await page(() => document.querySelector('#current-step').textContent && document.querySelector('#percent').textContent.endsWith('%')))
      assert.ok(await page(() => document.documentElement.scrollWidth <= innerWidth + 1), `${width}px · ${hash} 가로 넘침`)
      if (width === 390 && hash === 'home') await screenshot('mobile')
      if (width === 390 && hash === 'brief') await screenshot('mobile-brief')
    }
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await visit('brief')
  assert.equal(await page(() => getComputedStyle(document.querySelector('#steps')).position), 'sticky')
  await page(() => document.querySelector('[data-path="brief.designProblem"]').focus())
  assert.equal(await page(() => getComputedStyle(document.querySelector('#steps')).position), 'static')
  await page(() => document.activeElement.blur())
  assert.equal(await page(() => getComputedStyle(document.querySelector('#steps')).position), 'sticky')
  await click('#steps a[href="#first-fit"]')
  await until(() => query('main[data-route="first-fit"]'), '하단 다음 단계 이동')
  await click('#steps a[href="#brief"]')
  await until(() => query('main[data-route="brief"]'), '하단 이전 단계 이동')

  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  await page(() => {
    // Match the collapsed iframe and its clipped hit area on Netlify Production.
    const badge = document.createElement('iframe')
    badge.id = 'nl-badge-frame'
    badge.title = 'Powered by Netlify'
    badge.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 197px; height: 64px; border: 0; z-index: 2147483645; pointer-events: auto; clip-path: path("M 3 3 H 184 V 51 H 3 Z")'
    badge.srcdoc = '<button type="button">Powered by Netlify</button>'
    document.body.append(badge)
  })
  for (const width of [320, 360, 375, 390, 414, 768, 834, 1024]) {
    await call('Emulation.setDeviceMetricsOverride', {
      width, height: 844, deviceScaleFactor: 1, mobile: true,
      screenOrientation: { type: 'portraitPrimary', angle: 0 },
    })
    await tapStep('first-fit')
    await tapStep('brief')
    const layout = await page(() => {
      const badge = document.querySelector('#nl-badge-frame')
      const rect = badge.getBoundingClientRect()
      return {
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        badgeTouchable: document.elementFromPoint(rect.left + 10, rect.top + 20) === badge,
        buttonHeight: Math.min(...[...document.querySelectorAll('#steps a')].map(link => link.getBoundingClientRect().height)),
      }
    })
    assert.equal(layout.width, width)
    assert.ok(layout.scrollWidth <= width + 1, `${width}px · 가로 넘침`)
    assert.ok(layout.badgeTouchable, `${width}px · 배지 자체 터치 영역`)
    assert.ok(layout.buttonHeight >= 44, `${width}px · 버튼 터치 높이`)

    if ([320, 390, 414].includes(width)) {
      await tapStep('first-fit', 0.04)
      await tapStep('brief')
      await tapStep('first-fit', 0.96)
      await tapStep('recommendation')
      await tapStep('first-fit')
      await tapStep('brief')

      const designProblem = '[data-path="brief.designProblem"]'
      const savedProblem = await get(designProblem)
      await fill(designProblem, '')
      await page(() => document.querySelector('[data-action="save-brief"]').scrollIntoView({ block: 'center', behavior: 'instant' }))
      await tap('[data-action="save-brief"]')
      await until(() => page(() => document.querySelector('#status').textContent.includes('저장 전에 표시된 항목을 작성하세요.')), '필수 입력 안내')
      await fill(designProblem, savedProblem)
      await page(() => document.querySelector('[data-path="brief.designProblem"]').focus())
      assert.ok(await page(() => {
        const field = document.activeElement.getBoundingClientRect()
        const steps = document.querySelector('#steps')
        return getComputedStyle(steps).position === 'static' && field.bottom <= steps.getBoundingClientRect().top
      }), `${width}px · 입력 중 하단 이동 영역`)
      await page(() => {
        document.activeElement.blur()
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
      })
      assert.ok(await page(() => document.querySelector('[data-path="brief.designProblem"]').getBoundingClientRect().bottom
        <= document.querySelector('#steps').getBoundingClientRect().top), `${width}px · 마지막 입력란까지 스크롤`)
      await tap('[data-action="save-brief"]')
      await until(() => page(() => document.querySelector('#status').textContent.includes('의뢰 분석을 저장했습니다.')), '필수 입력 작성 후 저장')
      await tapStep('first-fit')
      await tap('#menu')
      await tap('nav a[href="#brief"]')
      await until(() => query('main[data-route="brief"]'), '학습 메뉴와 하단 이동 함께 사용')

      await call('Emulation.setDeviceMetricsOverride', {
        width: 844, height: width, deviceScaleFactor: 1, mobile: true,
        screenOrientation: { type: 'landscapePrimary', angle: 90 },
      })
      assert.ok(await page(() => matchMedia('(orientation: landscape)').matches))
      await tapStep('first-fit')
      await call('Emulation.setDeviceMetricsOverride', {
        width, height: 844, deviceScaleFactor: 1, mobile: true,
        screenOrientation: { type: 'portraitPrimary', angle: 0 },
      })
      await tapStep('brief')
    }
    console.log(`통과 · ${width}px 배지 표시 및 하단 좌표 터치`)
  }
  await page(() => document.querySelector('#nl-badge-frame').remove())
  await call('Emulation.setTouchEmulationEnabled', { enabled: false })
  await call('Emulation.clearDeviceMetricsOverride')
  if (process.env.QA_SCREENSHOTS) for (const hash of ['home', 'brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'board']) {
    await visit(hash)
    for (const width of [1440, 390]) await captureMasked(hash, width, hash === 'home' ? '.masthead' : 'main', ['FD2-QA'])
  }
  for (const [entry, hash] of [['student.html', 'brief'], ['teacherMonitor.html', 'teacher']]) {
    await call('Page.navigate', { url: new URL(entry, site).href })
    await until(() => query(`main[data-route="${hash}"]`), entry)
  }
  assert.deepEqual(errors, [], '브라우저 콘솔 오류')
  console.log('통과 · 재로딩, 교사 평가, 프로젝트 보관·불러오기, 이전 저장키 보존, 320/360/375/390/414/768/834/1024px 메뉴와 레이아웃, 콘솔')

  await call('Emulation.clearDeviceMetricsOverride')
  const stored = () => page(() => JSON.parse(localStorage.getItem('todaysFitProjects.v1')).active)
  await visit('brief')
  const original = await stored()
  await page(() => { window.confirm = () => false })
  await action('select-scenario:interview')
  assert.deepEqual(await stored(), original, '취소 후 저장 프로젝트 원문')
  await page(() => { window.confirm = () => true })
  for (const [scenario, purpose, changed] of [
    ['interview', '면접', '하의'], ['field-trip', '전시회 관람', '변화 없음'],
  ]) {
    await visit('brief')
    await action('select-scenario:' + scenario)
    await page(() => { window.qaBeforeScenarioReload = true })
    await call('Page.reload')
    await until(() => page(() => !window.qaBeforeScenarioReload && !!document.querySelector('.scenario-card')), '시나리오 문서 새로고침')
    await until(() => query('[data-action="select-scenario:' + scenario + '"][aria-pressed="true"]'), '시나리오 새로고침 복원')
    const switched = await stored()
    assert.equal(switched.conditions.purpose, purpose)
    assert.deepEqual(switched.brief, original.brief)
    assert.equal(switched.studio.imageId, original.studio.imageId)
    assert.deepEqual(switched.lab.history.slice(-original.lab.history.length), original.lab.history)
    assert.equal(switched.completedSteps.includes('lab'), false)
    await visit('board')
    assert.ok(await findText('현재 의뢰에서 완료한 통제 실험이 없습니다'))
    await visit('recommendation')
    await action('generate')
    assert.ok(await page(purpose => document.querySelector('.look-grid').innerText.includes(purpose), purpose))
    await fill('[data-path="review.decisionReason"]', '추천의 요소를 현재 의뢰에 맞게 검토했다.')
    await visit('lab')
    await bind('lab.changedDetail', changed)
    await bind('lab.maintainedDetail', '겉옷')
    await bind('lab.expectedEffect', 'B가 적합')
    await bind('lab.observation', purpose + ' 실험에서 확인한 결과')
    await action('save-lab')
    assert.equal((await stored()).lab.history[0].a.purpose, purpose)
    await visit('studio')
    await until(() => query('#outfits img[src^="blob:"]'), '시나리오 변경 후 재설계 이미지')
    await action('save-studio')
    await visit('review')
    await action('save-review')
    await visit('board')
    assert.ok(await findText(purpose + ' 실험에서 확인한 결과'))
    assert.equal(await query('#board-checklist'), false)
    await page(() => { window.print = () => { window.qaScenarioPrint = true }; window.qaScenarioPrint = false })
    await action('print')
    await until(() => query('.print-options-dialog[open]'), '시나리오 PDF 인쇄 옵션')
    await click('.print-options-dialog button[value="print"]')
    await until(() => page(() => window.qaScenarioPrint), '시나리오 PDF 렌더링')
    assert.ok(await page(purpose => document.querySelector('.fit-print-root').textContent.includes(purpose), purpose))
    const rendered = await call('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
    const bytes = Buffer.from(rendered.data, 'base64')
    assert.match(bytes.toString('latin1'), /\/MediaBox\s*\[0 0 84[0-9](?:\.\d+)? 59[0-9](?:\.\d+)?\]/)
    if (process.env.QA_SCREENSHOTS) await writeFile(join(process.env.QA_SCREENSHOTS, 'fit-' + scenario + '.pdf'), bytes)
    await page(() => window.dispatchEvent(new Event('afterprint')))
  }
  await visit('brief')
  await action('select-scenario:presentation')
  await visit('board')
  assert.ok(await findText('현재 의뢰에서 완료한 통제 실험이 없습니다'))
  assert.equal((await stored()).lab.history.length, original.lab.history.length + 2)
  console.log('통과 · 시나리오 변경 취소, 01 → 02 → 03 → 01, 새로고침, 실험·이미지 보존과 A4 PDF')
  const learningData = await page(() => localStorage.getItem('todaysFitProjects.v1'))
  await visit('home')
  demoOrigin = new URL(site).origin
  await page(() => { setTimeout(() => document.querySelector('.demo-launch').click(), 0) })
  await until(() => query('#demo-banner:not([hidden])'), '홈에서 데모 모드 시작')
  assert.ok(await query('main[data-route="brief"]'))
  assert.ok(await query('#auth[hidden]'))
  assert.equal(await query('nav a[href="#teacher"]'), false)
  assert.ok(await findText('학교 작품전'))
  assert.equal(await get('[data-path="learner.code"]'), 'DEMO')
  await action('save-brief')
  await visit('first-fit')
  assert.equal(await get('[data-path="firstFit.top"]'), '아이보리 셔츠')
  await until(() => query('main img[src^="blob:"]'), '가상 첫 코디 도식')
  await action('save-first-fit')
  await visit('recommendation')
  assert.ok(await findText('디자인 의뢰 · 학교 작품전 발표'))
  assert.ok(await query('[data-path="conditions.weather"][value="선선한 날"]:checked'))
  assert.equal(await query('.look'), false)
  await action('generate')
  assert.equal(await page(() => document.querySelectorAll('.look').length), 3)
  await visit('lab')
  await action('reset-lab')
  assert.deepEqual([await get('[data-path="lab.a.walkMinutes"]'), await get('[data-path="lab.b.walkMinutes"]')], ['10', '60'])
  assert.ok(await findText('신발 윗선보다 조금 짧은 스트레이트 슬랙스'))
  await action('save-lab')
  await visit('studio')
  assert.ok(await findText('기존 CLO 쇼트 재킷 · 예시'))
  await until(() => query('.work-media img[src^="blob:"]'), '가상 재킷 이미지')
  await action('replace')
  assert.equal(await page(() => document.querySelector('.composition-part.changed strong')?.textContent), '겉옷')
  assert.equal(await get('[data-path="studio.replaceReason"]'), '')
  await bind('studio.replaceReason', '쇼트 재킷으로 상하 비례를 조절한다.')
  await attach('#redesign-image')
  await until(() => page(() => document.querySelector('#status').textContent.includes('코디 도식 이미지를 저장했습니다.')), '데모 이미지 메모리 업로드')
  await action('save-studio')
  await visit('review')
  assert.ok(await findText('가상 동료 피드백'))
  assert.match(await get('[data-path="review.peerConsider"]'), /작품을 든 자세/)
  await action('save-review')
  await visit('board')
  assert.ok(await findText('발표용 가상 데모 데이터'))
  assert.ok(await findText('쇼트 재킷으로 상하 비례를 조절한다.'))
  assert.equal(await query('#board-checklist'), false)
  await action('save-board')
  assert.equal(await page(() => document.querySelector('#percent').textContent), '100%')
  await page(() => { window.print = () => { window.qaPrinted = true } })
  await action('print')
  await until(() => query('.print-options-dialog[open]'), '데모 인쇄 옵션')
  await click('.print-options-dialog button[value="print"]')
  await until(() => page(() => window.qaPrinted), '데모 인쇄 버튼')
  const demoPdf = await call('Page.printToPDF', { preferCSSPageSize: true })
  const demoPdfText = Buffer.from(demoPdf.data, 'base64').toString('latin1')
  assert.match(demoPdfText, /\/MediaBox\s*\[0 0 84[0-9](?:\.\d+)? 59[0-9](?:\.\d+)?\]/)
  assert.ok((demoPdfText.match(/\/Type\s*\/Page\b/g) ?? []).length >= 2)
  await page(() => window.dispatchEvent(new Event('afterprint')))
  await page(() => { setTimeout(() => document.querySelector('[data-action="new-project"]').click(), 0) })
  await until(() => query('main[data-route="brief"]'), '데모 다시 시작')
  assert.equal(await page(() => document.querySelector('#percent').textContent), '0%')
  await page(() => { setTimeout(() => document.querySelector('#exit-demo').click(), 0) })
  await until(async () => await query('#demo-banner[hidden]') && await query('.demo-launch'), '데모 종료 후 일반 홈')
  demoOrigin = null
  assert.equal(await page(() => localStorage.getItem('todaysFitProjects.v1')), learningData)
  assert.deepEqual(demoExternalRequests, [], '데모 외부 요청')
  assert.deepEqual(errors, [], '데모 콘솔 오류')
  console.log('통과 · 홈 데모 시작, 10개 발표 활동, 가상 데이터 표기, A4 PDF, 초기화·종료, 학생 저장소 분리')

  await call('Emulation.clearDeviceMetricsOverride')
  await page(async () => {
    const [{ mountTeacher }, { createProject }, { saveLabSnapshot }] = await Promise.all([
      import('/src/lms/views.js'), import('/src/projectStore.js'), import('/src/fitLab.js'),
    ])
    const before = createProject()
    before.brief = { impression: '재킷이 단정해 보이기를 원한다.', problem: '이동이 불편하다.', presentation: '짧은 발표' }
    before.firstFit.imageId = 'local-version-fixture'
    before.lab.history = [saveLabSnapshot(before, '2026-12-04T02:00:00Z')]
    const after = structuredClone(before)
    after.brief.problem = '포트폴리오를 들고 계단을 오를 때 밑단이 신발에 걸린다.\n걷는 조건을 다시 확인한다.'
    after.brief.presentation = ''
    after.brief.movement = '밑단을 줄여 보폭을 확보한다.'
    const versions = [before, after, after].map((draft, index) => ({
      id: `submission-${index + 1}`, version: index + 1, status: index ? 'resubmitted' : 'submitted', draft,
      submittedAt: `2026-12-0${index + 3}T03:00:00Z`,
    }))
    const student = { uid: 'virtual-learner', studentCode: 'FIT-QA', alias: '가상 학생', active: true, activeProjectId: 'record' }
    const project = { id: 'record', ownerUid: student.uid, currentStage: 'board', progress: 100, status: 'resubmitted' }
    const group = { id: 'test-class', name: '가상 학급' }
    const panel = Object.assign(document.createElement('div'), { id: 'version-test-teacher', className: 'lms-teacher' })
    document.querySelector('#content').replaceChildren(panel)
    window.qaVersionCalls = []
    mountTeacher(panel, {
      notice() {},
      image() {},
      async api(action, data) {
        window.qaVersionCalls.push([action, data?.version])
        if (action === 'classes.list') return [group]
        if (action === 'classes.records') return { group, students: [student], projects: [project] }
        if (action === 'projects.detail') return {
          project, profile: student, draft: after, stageData: {}, versions,
          feedback: [
            { id: 'comment', stageId: 'studio', submissionVersion: 1, title: '계단 검사', feedbackText: '보폭을 확인하세요.',
              response: { reason: '실제 보행으로 확인했어요.' } },
            { id: 'without-response', stageId: 'studio', submissionVersion: 1, title: '응답 작성은 별개', feedbackType: '수정 요청',
              feedbackText: '이동 동작을 확인하세요.', resubmitRequired: true, resubmittedVersion: 2, evaluatedVersion: 2,
              readAt: '2026-12-05T02:00:00Z', response: null },
          ],
        }
        if (action === 'projects.version') {
          const { id, ...snapshot } = versions.find(record => record.id === data.version)
          return snapshot
        }
        throw new Error(`예상하지 않은 비교 요청 ${action}`)
      },
    })
  })
  await until(() => query('#version-test-teacher [data-lms-action="record"]:not(:disabled)'), '가상 제출 이력')
  await click('#version-test-teacher [data-lms-action="record"]')
  await until(() => query('#version-test-teacher [data-value="versions"]:not(:disabled)'), '수정 및 제출 이력 탭')
  await click('#version-test-teacher [data-value="versions"]')
  await until(() => query('[data-lms-form="version-compare"] select[name="after"]'), '제출 버전 선택')
  assert.equal(await get('[data-lms-form="version-compare"] [name="after"]'), 'submission-3')
  await fill('[data-lms-form="version-compare"] [name="after"]', 'submission-2')
  await click('[data-lms-form="version-compare"] button[type="submit"]')
  await until(() => query('.version-table'), '항목별 비교표')
  assert.equal(await get('[data-lms-form="version-compare"] [name="after"]'), 'submission-2')
  const compared = await page(() => {
    const table = document.querySelector('.version-table')
    const brief = [...table.querySelectorAll('[data-version-stage="brief"] [data-version-status]')]
    return {
      headers: [...table.querySelectorAll('thead th strong')].map(node => node.textContent),
      counts: [...document.querySelectorAll('[data-version-count]')].map(node => node.textContent),
      rows: brief.map(row => [row.dataset.versionStatus, ...[...row.cells].slice(2).map(cell => cell.textContent)]),
      feedback: document.querySelector('.version-feedback').textContent,
      image: table.querySelector('img[data-image]')?.dataset.image,
      nestedBoard: Boolean(table.querySelector('table, .style-board')),
    }
  })
  assert.deepEqual(compared.headers, ['Version 1 · 최초 제출', 'Version 2 · 재제출'])
  assert.match(compared.counts[0], /변경 항목 3개/)
  assert.match(compared.counts[1], /유지 항목 [1-9]\d*개/)
  assert.deepEqual(compared.rows.map(row => row[0]), ['unchanged', 'changed', 'removed', 'added'])
  assert.equal(compared.rows[1][1], '이동이 불편하다.')
  assert.match(compared.rows[1][2], /걸린다\.\n걷는 조건/)
  assert.match(compared.feedback, /Version 1 당시 작성[\s\S]*보폭을 확인하세요\.[\s\S]*실제 보행으로 확인했어요\./)
  assert.match(compared.feedback, /읽음 · 반영 기록 미작성 · 재제출 완료 \(Version 2\) · 평가 완료/)
  assert.equal(compared.image, 'local-version-fixture')
  assert.equal(compared.nestedBoard, false)
  await click('[data-version-filter="changed"]')
  assert.equal(await page(() => document.querySelectorAll('[data-version-status="unchanged"]:not([hidden])').length), 0)
  assert.equal(await page(() => document.querySelector('[data-version-stage="lab"]').hidden), true)
  await click('[data-version-expand]')
  await until(() => query('.version-dialog[open] .version-table'), '전체 화면 비교')
  assert.equal(await page(() => document.querySelector('.version-dialog [data-version-filter="changed"]').getAttribute('aria-pressed')), 'true')
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  assert.ok(await page(() => {
    const scroll = document.querySelector('.version-dialog .version-table-scroll')
    return scroll.scrollWidth > scroll.clientWidth && document.documentElement.scrollWidth <= innerWidth
  }))
  await click('[data-version-filter="all"]')
  assert.ok(await query('.version-dialog [data-version-status="unchanged"]:not([hidden])'))
  await click('[data-version-close]')
  await until(() => query('[data-version-results] .version-table'), '비교 화면 복귀')
  await fill('[data-lms-form="version-compare"] [name="after"]', 'submission-3')
  await click('[data-lms-form="version-compare"] button[type="submit"]')
  await until(() => findText('Version 3 · 재제출'), '후속 재제출 버전 선택')
  await until(() => page(() => document.querySelector('.version-table thead th:last-child strong')?.textContent === 'Version 3 · 재제출'), '세 번째 제출의 비교 열')
  await fill('[data-lms-form="version-compare"] [name="before"]', 'submission-3')
  await click('[data-lms-form="version-compare"] button[type="submit"]')
  await until(() => findText('서로 다른 제출 버전을 선택하세요.'), '동일한 제출 비교 거절')
  assert.deepEqual(await page(() => window.qaVersionCalls), [['classes.list', null], ['classes.records', null],
    ['projects.detail', null], ['projects.version', 'submission-1'], ['projects.version', 'submission-2'],
    ['projects.version', 'submission-1'], ['projects.version', 'submission-3']])
  await click('#version-test-teacher [data-lms-action="pane"][data-value="feedback"]')
  await until(() => findText('읽음 · 반영 기록 미작성 · 재제출 완료 (Version 2) · 평가 완료'), '교사 피드백 관리의 독립 상태')
  await call('Emulation.clearDeviceMetricsOverride')
  console.log('통과 · 제출 3개 버전 선택, 변경·추가·삭제·유지, 피드백 연결, 전체 화면과 모바일 가로 스크롤')

  if (authSite) {
    await call('Emulation.clearDeviceMetricsOverride')
    await call('Page.navigate', { url: new URL('#home', authSite).href })
    await until(() => query('#lms-guest:not([hidden])'), '운영 모드 학생·교사 로그인')
    assert.equal(await query('#lms-guest a[href="#student-login"]'), true)
    await page(() => document.querySelector('.hero a[href="#brief"]').click())
    await until(() => query('#student-login-form button:not(:disabled)'), '실제 활동 시작의 인증 확인')
    assert.equal(await query('[data-action="save-brief"]'), false)
    await call('Page.navigate', { url: new URL('#teacher', authSite).href })
    await until(() => query('#teacher-login-panel'), '교사 로그인에서 Google 계정 버튼 표시')
    assert.equal(await query('.lms-teacher'), false)
    assert.equal(await query('#teacher-form'), false)
    await call('Page.navigate', { url: new URL('teacherMonitor.html', authSite).href })
    await until(() => query('#teacher-access-link:not([hidden])'), '기존 교사 주소의 로그인 차단')
    assert.ok(await query('#teacher-dashboard[hidden]'))
    assert.equal(legacyBackendRequests, 0, '미인증 상태의 레거시 데이터 호출')
    assert.deepEqual(errors, [], '인증 모드 브라우저 콘솔 오류')
    console.log('통과 · 학생과 교사 로그인 분리, 실제 학습 및 교사 주소 직접 접근 차단, 미인증 레거시 데이터 요청 없음')
    demoOrigin = new URL(authSite).origin
    await call('Page.navigate', { url: new URL('?demo=1#brief', authSite).href })
    await until(() => query('#demo-banner:not([hidden])'), 'Firebase 설정을 포함한 빌드의 데모')
    assert.ok(await query('#auth[hidden]'))
    assert.equal(await query('nav a[href="#teacher"]'), false)
    await action('save-brief')
    assert.deepEqual(demoExternalRequests, [], 'Firebase 설정이 있어도 데모 외부 요청 없음')
    assert.deepEqual(errors, [], 'Firebase 설정을 포함한 빌드의 데모 콘솔 오류')
  }
  if (lmsSite) {
    assert.equal(new URL(lmsSite).hostname, '127.0.0.1')
    async function signInQaTeacher() {
      const { googleToken } = await (await fetch(new URL('/__test-teacher', lmsSite))).json()
      await page(async () => {
        const { signInEmulatedTeacher } = await import('/tests/lms-teacher-auth.js')
        window.qaSignInTeacher = signInEmulatedTeacher
      })
      await page(token => window.qaSignInTeacher(token), googleToken)
    }
    await call('Emulation.clearDeviceMetricsOverride')
    await call('Page.navigate', { url: new URL('#teacher', lmsSite).href })
    await until(() => query('#teacher-login-panel:not(:disabled)'), 'LMS 교사 로그인 화면')
    const credentialFixture = process.env.FIT_QA_EMULATOR_CREDENTIAL_ONLY === '1'
    if (credentialFixture) {
      await signInQaTeacher()
    } else {
    const { googleToken } = await (await fetch(new URL('/__test-teacher', lmsSite))).json()
    await call('Runtime.evaluate', { expression: "document.querySelector('#teacher-login-panel').click()", userGesture: true })
    const popup = await until(async () => {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      return list.find(target => /^http:\/\/(?:127\.0\.0\.1|localhost):9099\/emulator\/auth\/handler\?/.test(target.url))
    }, 'Firebase Google 로그인 팝업').catch(async error => {
      const loginError = await page(() => document.querySelector('#lms-login-error').textContent)
      throw new Error(`${error.message} · ${loginError || '로그인 화면에 오류 없음'}`)
    })
    const picker = new WebSocket(popup.webSocketDebuggerUrl)
    try {
      await new Promise((resolve, reject) => {
        picker.addEventListener('open', resolve, { once: true })
        picker.addEventListener('error', reject, { once: true })
      })
      const selection = new Promise((resolve, reject) => {
        picker.addEventListener('message', ({ data }) => resolve(JSON.parse(data)), { once: true })
        picker.addEventListener('error', reject, { once: true })
      })
      picker.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
        returnByValue: true, awaitPromise: true,
        expression: `(async () => {
          if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
          const item = [...document.querySelectorAll('.js-reuse-account')].find(el => JSON.parse(decodeURIComponent(el.dataset.idToken)).email === ${JSON.stringify(googleToken.email)});
          if (item) setTimeout(() => item.click(), 100);
          return Boolean(item);
        })()`,
      } }))
      assert.equal((await selection).result?.result?.value, true, '팝업에서 승인된 테스트 교사 선택')
    } finally { picker.close() }
    }
    const press = name => click(`[data-lms-action="${name}"]`)
    const pane = name => click(`[data-lms-action="pane"][data-value="${name}"]`)
    const submitForm = name => click(`[data-lms-form="${name}"] [type="submit"]`)
    await until(() => query('[data-lms-action="pane"]:not(:disabled)'), '교사용 대시보드 로드')
    await pane('students')
    await until(() => query('[data-lms-form="class-create"]'), '학급 생성')
    await fill('[data-lms-form="class-create"] [name="name"]', '브라우저 통합 검증 학급')
    await fill('[data-lms-form="class-create"] [name="prefix"]', 'UI' + Date.now().toString().slice(-8))
    await submitForm('class-create')
    await until(() => query('[data-lms-form="student-batch"] button:not(:disabled)'), '교사 일괄 등록 폼')
    const classId = await get('select[name="classId"]')
    const rubricField = name => `[data-lms-form="rubric"] [name="${name}"]`
    const rubricTotal = () => page(() => document.querySelector('[data-lms-rubric-total]')?.value)
    const rubricReady = () => query('[data-lms-form="rubric"] button:not(:disabled)')
    const courseCriteria = '패션디자인 의뢰 조건 해석'
    await pane('assessment')
    await until(rubricReady, '빈 학급에서도 평가 기준 설정')
    assert.equal(await rubricTotal(), '16')
    assert.ok(await findText('등록된 학생이 없습니다.'))
    await fill(rubricField('label0'), courseCriteria)
    await fill(rubricField('points0'), '5')
    assert.equal(await rubricTotal(), '17')
    await submitForm('rubric')
    await until(rubricReady, '빈 학급 루브릭 저장')
    await press('refresh-class')
    await until(rubricReady, '학급 새로고침 뒤 루브릭 복원')
    assert.equal(await get(rubricField('label0')), courseCriteria)
    assert.equal(await rubricTotal(), '17')
    await page(() => { window.qaBeforeRubricReload = true })
    await call('Page.reload')
    await until(() => page(() => !window.qaBeforeRubricReload), '교사 페이지 새로고침')
    await until(() => query('[data-lms-action="pane"][data-value="assessment"]:not(:disabled)'), '새로고침 후 교사 세션')
    if (await get('select[name="classId"]') !== classId) await fill('select[name="classId"]', classId)
    await until(() => query('[data-lms-action="pane"][data-value="assessment"]:not(:disabled)'), '새로고침 후 학급 복원')
    await pane('assessment')
    await until(rubricReady, '새로고침 후 저장된 학급 기준')
    assert.equal(await get(rubricField('label0')), courseCriteria)
    assert.equal(await rubricTotal(), '17')
    await pane('students')
    await fill('[data-lms-form="class-create"] [name="name"]', '브라우저 통합 검증 별도 학급')
    await fill('[data-lms-form="class-create"] [name="prefix"]', 'UQ' + Date.now().toString().slice(-8))
    await submitForm('class-create')
    await until(async () => (await get('select[name="classId"]')) !== classId && await query('[data-lms-form="student-batch"] button:not(:disabled)'), '다른 학급 선택')
    await pane('assessment')
    await until(rubricReady, '다른 학급의 평가 기준')
    assert.equal(await rubricTotal(), '16')
    if (process.env.QA_SCREENSHOTS) for (const width of [1440, 390])
      await captureMasked('class-rubric', width, '.card:has([data-lms-form="rubric"])')
    await fill('select[name="classId"]', classId)
    await until(async () => (await get(rubricField('label0'))) === courseCriteria, '평가 메뉴에서 학급 전환 시 개별 루브릭 복원')
    assert.equal(await rubricTotal(), '17')
    await pane('students')
    const suffix = randomBytes(4).toString('hex').toUpperCase()
    const csv = `studentCode,displayName\nFIT-Q${suffix}A,UI 학습자 A\nFIT-Q${suffix}B,UI 학습자 B`
    await fill('[data-lms-form="student-batch"] [name="students"]', csv)
    await submitForm('student-batch')
    await until(() => query('.lms-credentials code'), '학교 서버 PIN 발급')
    const secrets = await page(() => [...document.querySelector('.lms-credentials li').children].map(el => el.textContent))
    const [code, pin] = secrets
    assert.ok(/^\d{12}$/.test(pin), '발급된 PIN 형식')
    const selectAssessmentStudent = () => page(code => {
      const row = [...document.querySelectorAll('tr')].find(item => item.querySelector('th')?.textContent === code)
      row.querySelector('[data-lms-action="assessment-student"]').click()
    }, code)
    assert.ok(await page(async () => {
      const createObjectURL = URL.createObjectURL
      const linkClick = HTMLAnchorElement.prototype.click
      let file, filename
      try {
        URL.createObjectURL = blob => { file = blob; return 'blob:test' }
        HTMLAnchorElement.prototype.click = function () { filename = this.download }
        document.querySelector('[data-lms-action="export-credentials"]').click()
      } finally {
        URL.createObjectURL = createObjectURL
        HTMLAnchorElement.prototype.click = linkClick
      }
      const records = [...document.querySelectorAll('.lms-credentials li')].map(row => [...row.children].map(el => el.textContent))
      const content = await file?.text() ?? ''
      return filename === 'fit-initial-credentials.csv' && records.length === 2 &&
        records.every(([studentCode, studentPin]) => content.includes(`"${studentCode}","${studentPin}"`))
    }), '발급된 두 학생의 초기 로그인 정보 CSV')
    await fill('[data-lms-form="student-batch"] [name="students"]', csv)
    await submitForm('student-batch')
    await until(() => findText('이미 발급된 학습자 코드'), '기존 코드 중복 표시')
    assert.equal(await get('[data-lms-form="student-batch"] [name="students"]'), csv)
    await pane('assessment')
    await until(rubricReady, '미시작 학급의 루브릭 표시')
    await selectAssessmentStudent()
    await until(() => findText('평가할 프로젝트가 없습니다.'), '미시작 학생 평가 안내')
    assert.equal(await query('[data-lms-form="assessment"]'), false)
    assert.equal(await rubricTotal(), '17')
    console.log('통과 · 빈 학급의 루브릭 저장과 실시간 총 배점, 학급 전환·새로고침, 미시작 학생 평가 안내')
    await pane('export')
    for (const [type, prefix] of [
      ['roster', 'fit-students'], ['progress', 'fit-progress'], ['assessment', 'fit-assessment'],
      ['learning', 'fit-learning-records'], ['feedback', 'fit-feedback'], ['summary', 'fit-class-summary'],
    ]) {
      await page(() => {
        window.qaDownload = null
        const createObjectURL = URL.createObjectURL
        const linkClick = HTMLAnchorElement.prototype.click
        let file
        URL.createObjectURL = blob => {
          if (blob.type.startsWith('text/csv')) file = blob
          return createObjectURL(blob)
        }
        HTMLAnchorElement.prototype.click = function () {
          if (!file || !this.download.endsWith('.csv')) return linkClick.call(this)
          window.qaDownload = file.arrayBuffer().then(buffer => ({
            filename: this.download, bom: Array.from(new Uint8Array(buffer).slice(0, 3)),
            csv: new TextDecoder().decode(buffer),
          }))
          URL.createObjectURL = createObjectURL
          HTMLAnchorElement.prototype.click = linkClick
        }
      })
      await press('export-' + type)
      const emitted = await until(() => page(() => window.qaDownload), type + ' CSV 다운로드')
      assert.ok(emitted.filename.startsWith(prefix + '_'))
      assert.deepEqual(emitted.bom, [239, 187, 191])
      assert.ok(!emitted.csv.includes(pin))
      if (['roster', 'progress', 'summary'].includes(type)) assert.ok(emitted.csv.includes(code))
      await until(() => query(`[data-lms-action="export-${type}"]:not(:disabled)`), type + ' CSV 버튼 복원')
    }
    await click('#lms-logout')
    await until(() => query('#lms-guest:not([hidden])'), '교사 로그아웃')
    await click('#lms-guest a[href="#student-login"]')
    await until(() => query('#student-login-form'), '학생 PIN 로그인')
    await fill('#student-login-form [name="code"]', code)
    await fill('#student-login-form [name="pin"]', pin)
    const beforeTemporaryFailure = errors.length
    delaySessionCheck = true
    await call('Fetch.enable', { patterns: [{ urlPattern: '*fit-lms?action=session' }] })
    await click('#student-login-form [type="submit"]')
    await until(() => query('#lms-session-retry'), 'Firebase 인증 후 학교 서버 응답 실패 표시')
    assert.equal(await query('[data-multi-path="brief.impression"]'), false)
    assert.ok(await findText('테스트 중 일시적인 학습 서버 연결 오류'))
    await call('Fetch.disable')
    const unexpected = errors.splice(beforeTemporaryFailure).filter(error => !/503.*fit-lms\?action=session/u.test(error))
    errors.push(...unexpected)
    await click('#lms-session-retry')
    await until(() => query('[data-multi-path="brief.impression"]'), '학생 화면 로드')
    await action('select-scenario:interview')
    const evidence = '작품을 들고 이동하며 발표용 재킷을 유지합니다.'
    await page(() => { document.querySelector('[data-choice-other="brief.impression"]').closest('details').open = true })
    await fill('[data-choice-other="brief.impression"]', evidence)
    await until(() => page(() => document.querySelector('#cloud-message').textContent.includes('모든 변경사항이 저장되었습니다')), '서버 자동 저장 확인')
    const network = { latency: 0, downloadThroughput: -1, uploadThroughput: -1 }
    await call('Network.emulateNetworkConditions', { ...network, offline: true })
    await until(() => page(() => !navigator.onLine), '브라우저 오프라인 전환')
    await click('[data-path="brief.movement"][value="보폭과 하의 길이"]')
    await until(() => page(() => document.querySelector('#cloud-message').textContent.includes('인터넷 연결이 끊어졌습니다')), '오프라인 저장 대기 표시')
    await call('Network.emulateNetworkConditions', { ...network, offline: false })
    await until(() => page(() => document.querySelector('#cloud-message').textContent.includes('모든 변경사항이 저장되었습니다')), '네트워크 복구와 재저장')
    await visit('first-fit')
    await attach('#first-image')
    await until(() => query('.asset-download[href^="blob:"][download$=".png"]'), '학생 브라우저 이미지 미리보기와 다운로드')
    assert.ok(await findText('이미지 파일은 이 브라우저에 보관됩니다'))
    await click('#lms-logout')
    await until(() => query('#lms-guest:not([hidden])'), '학생 로그아웃')
    assert.equal(await findText(evidence), false)
    await click('#lms-guest a[href="#teacher"]')
    await until(() => query('#teacher-login-panel'), '교사 재로그인')
    await signInQaTeacher()
    await until(() => query('[data-lms-action="pane"]:not(:disabled)'), '교사 대시보드 재접속')
    if (await get('select[name="classId"]') !== classId) await fill('select[name="classId"]', classId)
    await until(() => query('[data-lms-action="record"]:not(:disabled)'), '학생 과정 조회 버튼')
    if (process.env.QA_SCREENSHOTS) for (const width of [1440, 390])
      await captureMasked('teacher-dashboard', width, 'main', [code, pin])
    await press('record')
    await until(() => findText(evidence), '교사 화면에서 학생 저장값 조회')
    assert.ok(await findText('패션기업 현장실습 면접'))
    assert.ok(await findText('보폭과 하의 길이'))
    await click('[data-lms-action="stage"][data-value="first-fit"]')
    await until(() => findText('학생 브라우저에 보관된 이미지입니다'), '교사에게 로컬 이미지 별도 제출 안내')
    assert.equal(await query('.asset-download'), false)
    await click('[data-lms-action="stage"][data-value="lab"]')
    await until(() => query('[data-lms-action="new-feedback"][data-value="lab"]'), 'FIT LAB 탭')
    await press('new-feedback')
    await until(() => query('[data-lms-form="feedback"]'), 'FIT LAB 피드백 양식')
    await fill('[data-lms-form="feedback"] [name="title"]', '기장 확인')
    await fill('[data-lms-form="feedback"] [name="feedbackText"]', '재킷을 유지한 근거를 의뢰 조건에 연결해 보세요.')
    await submitForm('feedback')
    await until(() => query('.lms-feedback'), '교사 피드백 서버 저장')
    await click('#lms-logout')
    await until(() => query('#lms-guest:not([hidden])'), '교사 세션 종료')
    await click('#lms-guest a[href="#student-login"]')
    await until(() => query('#student-login-form'), '학생 다시 로그인')
    await fill('#student-login-form [name="code"]', code)
    await fill('#student-login-form [name="pin"]', pin)
    await click('#student-login-form [type="submit"]')
    await until(() => page(() => document.querySelector('#lms-feedback').textContent.includes('(1)')), '미확인 피드백 수 표시')
    await visit('brief')
    assert.ok(await query('[data-action="select-scenario:interview"][aria-pressed="true"]'))
    await visit('first-fit')
    await until(() => query('.asset-download[href^="blob:"]'), '재로그인 후 학생 브라우저 이미지 복원')
    await click('#lms-feedback')
    await until(() => findText('재킷을 유지한 근거를 의뢰 조건에 연결해 보세요.'), '학생의 교사 피드백 열람')
    await press('feedback-open')
    await until(() => query('[data-route="lab"]'), '피드백에서 해당 학습 단계로 이동')
    await until(() => page(() => document.querySelector('#lms-feedback').textContent === '선생님의 피드백'), '읽은 피드백 알림 해제')
    await until(() => page(() => document.querySelector('#cloud-message')?.textContent.includes('모든 변경사항이 저장되었습니다')), '제출 검증 전 자동 저장 완료')
    const projectId = await page(async () => {
      const [{ getEmulatedLmsUser }, { createDemoSession }, { saveLabSnapshot }] = await Promise.all([
        import('/tests/lms-teacher-auth.js'), import('/src/demo.js'), import('/src/fitLab.js'),
      ])
      window.qaFeedbackRequest = async (action, data = {}) => {
        const token = await getEmulatedLmsUser().getIdToken()
        const response = await fetch('/.netlify/functions/fit-lms?action=' + action, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(data),
        })
        const payload = await response.json()
        if (!response.ok) throw new Error(`${action} (${response.status}) ${payload.error}`)
        return payload
      }
      const [project] = await window.qaFeedbackRequest('projects.list')
      const detail = await window.qaFeedbackRequest('projects.detail', { projectId: project.id })
      const draft = createDemoSession().workspace.active
      draft.firstFit.imageId = detail.draft.firstFit.imageId
      draft.savedPrediction = { prediction: draft.firstFit.prediction, predictionReason: draft.firstFit.predictionReason }
      draft.recommendationGenerated = true
      draft.recommendedConditions = { ...draft.conditions }
      draft.lab.history = [saveLabSnapshot(draft)]
      draft.studio.works[0].imageId = draft.studio.imageId = draft.firstFit.imageId
      draft.studio.replacements = { outer: draft.studio.works[0].id }
      draft.studio.replaceReason = '발표용 어깨선을 유지하여 상하 비례를 조정한다.'
      draft.completedSteps = ['brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'board']
      draft.lastRoute = 'board'
      const result = await window.qaFeedbackRequest('projects.submit', { projectId: project.id, draft, expectedRevision: detail.project.revision })
      if (result.submissionVersion !== 1) throw new Error('최초 제출 버전이 다릅니다.')
      return project.id
    })
    async function becomeQaTeacher() {
      await click('#lms-logout')
      await until(() => query('#lms-guest:not([hidden])'), '학생 세션 종료')
      await click('#lms-guest a[href="#teacher"]')
      await until(() => query('#teacher-login-panel:not(:disabled)'), '교사 로그인 준비')
      await signInQaTeacher()
      await until(() => query('[data-lms-action="pane"]:not(:disabled)'), '교사 세션')
    }
    async function becomeQaStudent() {
      await click('#lms-logout')
      await until(() => query('#lms-guest:not([hidden])'), '교사 세션 종료')
      await click('#lms-guest a[href="#student-login"]')
      await until(() => query('#student-login-form button:not(:disabled)'), '학생 로그인 준비')
      await fill('#student-login-form [name="code"]', code)
      await fill('#student-login-form [name="pin"]', pin)
      await click('#student-login-form [type="submit"]')
      await until(() => query('#lms-member:not([hidden])'), '학생 세션')
    }
    async function openQaAssessment() {
      if (await get('select[name="classId"]') !== classId) await fill('select[name="classId"]', classId)
      await until(() => query('[data-lms-action="pane"][data-value="assessment"]:not(:disabled)'), '과정 평가 메뉴 사용 가능')
      await pane('assessment')
      await until(rubricReady, '교사 재로그인 후 학급 루브릭')
      assert.equal(await get(rubricField('label0')), courseCriteria)
      await selectAssessmentStudent()
      await until(() => query('[data-lms-form="assessment"] button:not(:disabled)'), '제출 버전의 개별 평가 양식')
    }
    async function fillQaAssessment(version) {
      assert.equal(await get('select[name="assessment-version"]'), String(version))
      for (let index = 0; index < 4; index++) {
        await fill(`[data-lms-form="assessment"] [name="score${index}"]`, index === 3 ? '3' : '4')
        await fill(`[data-lms-form="assessment"] [name="rationale${index}"]`, '보행과 비례를 확인했다.')
      }
      await fill('[data-lms-form="assessment"] [name="finalFeedback"]', `Version ${version} 작품 평가 완료`)
    }
    await becomeQaTeacher()
    await openQaAssessment()
    if (process.env.QA_SCREENSHOTS) for (const width of [1440, 390]) {
      await captureMasked('student-assessment', width, '[data-assessment-selection]', [code, pin])
    }
    await fillQaAssessment(1)
    await submitForm('assessment')
    await until(() => findText('제출 버전 1 · 평가 초안'), '개별 평가 초안 저장')
    await click('[data-lms-form="assessment"] [name="publish"][value="true"]')
    await until(() => findText('제출 버전 1 · 평가 공개됨'), '최초 제출 평가 공개')
    const { feedbackId } = await page(projectId => window.qaFeedbackRequest('feedback.write', {
      projectId, stageId: 'studio', feedbackType: '수정 요청', title: '재제출 상태 확인', feedbackText: '상하 비례를 확인하세요.',
      revisionRequested: true, resubmitRequired: true,
    }), projectId)
    await becomeQaStudent()
    await click('#lms-feedback')
    await until(() => findText('반영 기록 미작성 · 재제출 필요'), '재제출 전 독립 상태 확인')
    assert.equal(await page(async (projectId, feedbackId) => {
      await window.qaFeedbackRequest('feedback.read', { projectId, feedbackId })
      const detail = await window.qaFeedbackRequest('projects.detail', { projectId })
      detail.draft.studio.replaceReason = '걷는 동작을 확인하여 재킷의 비례를 다시 조정했다.'
      return (await window.qaFeedbackRequest('projects.submit', {
        projectId, draft: detail.draft, expectedRevision: detail.project.revision,
      })).submissionVersion
    }, projectId, feedbackId), 2)
    await becomeQaTeacher()
    await openQaAssessment()
    assert.ok(await query('select[name="assessment-project"]'))
    await fill('select[name="assessment-version"]', '1')
    await until(() => findText('Version 1 작품 평가 완료'), '이전 공개 평가 조회')
    assert.equal(await query('[data-lms-form="assessment"]'), false)
    await fill('select[name="assessment-version"]', '2')
    await until(() => query('[data-lms-form="assessment"] button:not(:disabled)'), '재제출 버전의 개별 평가')
    await fillQaAssessment(2)
    await click('[data-lms-form="assessment"] [name="publish"][value="true"]')
    await until(() => findText('제출 버전 2 · 평가 공개됨'), '재제출 버전 평가 공개')
    console.log('통과 · 최초 제출·재제출 버전 선택, 개별 평가 초안·공개, 이전 평가 읽기 전용 조회')
    await becomeQaStudent()
    await click('#lms-feedback')
    const completedFeedback = () => findText('읽음 · 반영 기록 미작성 · 재제출 완료 (Version 2) · 평가 완료')
    await until(completedFeedback, '재로그인 후 반영 미작성·재제출·평가 완료 상태')
    assert.ok(await findText('평가 대상 제출 버전 2'))
    await page(() => { window.qaBeforeAssessmentReload = true })
    await call('Page.reload')
    await until(() => page(() => !window.qaBeforeAssessmentReload), '평가 후 페이지 새로고침')
    await until(completedFeedback, '새로고침 후 재제출 및 평가 상태 유지')
    await visit('brief')
    assert.ok(await query('[data-multi-path="brief.impression"]:disabled'))
    assert.equal(await page(() => [...document.querySelectorAll('.scenario-card')].every(button => button.disabled)), true)
    assert.ok(await findText('평가 완료'))
    await visit('board')
    assert.equal(await query('[data-action="final-submit"]'), false)
    assert.ok(await query('[data-action="new-project"]:not(:disabled)'))
    console.log('통과 · 학생 화면에서 반영 미작성·재제출·평가 독립 상태 및 평가 후 새로고침·편집 제한')
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
    assert.ok(await page(() => document.documentElement.scrollWidth <= window.innerWidth))
    assert.deepEqual(errors, [], 'LMS 브라우저 콘솔 오류')
    console.log(`통과 · LMS 교사 ${credentialFixture ? '에뮬레이터 자격 증명 (팝업 제외)' : 'Google 팝업'}, 계정 발급, 학생 PIN, 인증 재확인, 자동 저장, 피드백·읽음, CSV 6종`)
  }
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: 0, method: 'Browser.close' }))
    await delay(600)
    socket.close()
  }
  browser.kill()
  if (dirname(profile) === root && basename(profile).startsWith('todays-fit-test-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 4 }).catch(() => {})
  }
}
