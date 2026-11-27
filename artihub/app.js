import { bindFrame, exampleFlow, layers, showGraph } from './flow.js'

const byId = id => document.getElementById(id)
let activeNode
let activeVersion
let graphView
let zoomPercent = 100
function changeZoom(value) {
  zoomPercent = Math.max(25, Math.min(200, value))
  byId('zoom-reset').textContent = `${zoomPercent}%`
  byId('zoom-out').disabled = !graphView || zoomPercent === 25
  byId('zoom-in').disabled = !graphView || zoomPercent === 200
  byId('zoom-reset').disabled = !graphView
  graphView?.zoom(zoomPercent / 100)
}
byId('zoom-out').onclick = () => changeZoom(zoomPercent - 25)
byId('zoom-in').onclick = () => changeZoom(zoomPercent + 25)
byId('zoom-reset').onclick = () => changeZoom(100)
const uid = () => crypto.randomUUID()
const status = message => { byId('status').textContent = message }
const empty = () => ({ format: 'artihub/1', name: '未命名项目', goal: '', scenes: [], items: [], events: [] })
const item = (kind, name, content, parent = '') => ({ id: uid(), kind, name, content, parent })
const event = (type, target, text, scenes = []) => ({ type, target, text, scenes, time: new Date().toISOString() })

function demo() {
  const project = empty()
  project.name = '消息偏好设置 · 示例'
  project.goal = '让用户保存偏好后看到明确反馈。'
  project.scenes = ['关闭邮件提醒并保存，确认开关保持关闭', '保存后出现成功提示']
  const page = `<meta charset="utf-8"><style>body{margin:0;background:#faf9f6;color:#323c35;font:16px/1.6 system-ui}header{padding:14px 22px;border-bottom:1px solid #ddd;background:white}main{padding:24px}article{background:white;padding:18px;border:1px solid #ddd;border-radius:10px}label{display:block;margin:12px 0}button{background:#284e3c;color:white;padding:8px 18px;border:0;border-radius:6px}h1{font-size:24px}</style><header>松间工作室</header><main><h1>消息偏好</h1><article><strong>通知渠道</strong><label><input type="checkbox" checked> 邮件提醒</label><label><input type="checkbox" checked> 站内提醒</label><button id="save">保存设置</button> <output></output></article></main>`
  const base = item('baseline', '原版 · 消息偏好', page)
  const draft = item('variant', '方案 A · 保存反馈', page + `<script>document.querySelector('button').onclick=()=>document.querySelector('output').textContent='已保存'</script>`, base.id)
  project.items.push(base, draft)
  project.events.push(event('baseline', base.id, '示例基线已确认'))
  return project
}

const database = await new Promise((resolve, reject) => {
  const request = indexedDB.open('artihub-workspace', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('projects')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
let project = await new Promise((resolve, reject) => {
  const request = database.transaction('projects').objectStore('projects').get('active')
  request.onsuccess = () => resolve(request.result ?? demo())
  request.onerror = () => reject(request.error)
})
function persist() {
  const transaction = database.transaction('projects', 'readwrite')
  transaction.objectStore('projects').put(project, 'active')
  transaction.onabort = () => status('浏览器保存失败，请导出项目备份。')
}
const find = id => project.items.find(entry => entry.id === id)
const baseline = () => project.events.findLast(entry => entry.type === 'baseline')?.target
const selected = () => find(byId('right').value)
function options(id, items, preferred) {
  const select = byId(id)
  select.replaceChildren(...items.map(entry => new Option(entry.name, entry.id)))
  if (items.some(entry => entry.id === preferred)) select.value = preferred
}
function preview(container, entry) {
  const host = byId(container)
  if (!entry) { host.textContent = '等待导入'; return }
  const width = byId('width').value
  const isImage = entry.kind === 'reference'
  const element = document.createElement(isImage ? 'img' : 'iframe')
  element.style.width = width === 'auto' ? '100%' : `${width}px`
  if (isImage) { element.alt = entry.name; element.src = entry.content }
  else {
    element.title = entry.name
    element.setAttribute('sandbox', 'allow-scripts')
    element.srcdoc = entry.content
  }
  host.replaceChildren(element)
  if (entry.flow) {
    const flow = entry.flow
    function open(id) {
      const node = flow.nodes.find(candidate => candidate.id === id)
      const outgoing = flow.edges.filter(edge => edge.from === id)
      const navigate = container === 'review' ? dest => graphView.jump(dest) : open
      if (node.html?.trim()) {
        host.replaceChildren(element)
        bindFrame(element, node, outgoing, navigate)
      } else {
        const title = document.createElement('h3')
        title.textContent = node.title
        const summary = document.createElement('div')
        summary.className = 'node-summary'
        summary.append(title, node.description ?? '')
        for (const edge of outgoing) {
          const button = document.createElement('button')
          button.textContent = edge.label
          button.onclick = () => navigate(edge.to)
          summary.append(button)
        }
        host.replaceChildren(summary)
      }
    }
    open(container === 'review' && flow.nodes.some(node => node.id === activeNode) ? activeNode : layers(flow)[0][0])
  }
}
function renderGraph() {
  const current = selected()
  if (activeVersion !== current?.id) activeNode = undefined
  activeVersion = current?.id
  if (!current) {
    graphView = undefined
    changeZoom(zoomPercent)
    byId('graph').textContent = '导入复刻版或添加示例开始查看路径。'
    byId('flow-position').textContent = ''
    return
  }
  const flow = current.flow ?? {format:'artihub-flow/1', nodes:[{id:'page',title:current.name,html:current.content}], edges:[]}
  graphView = showGraph(flow, byId('graph'), byId('flow-mode').value, activeNode, id => {
    activeNode = id
    byId('flow-position').textContent = `当前 · ${flow.nodes.find(node => node.id === id).title}`
    preview('review', current)
  }, zoomPercent / 100)
  changeZoom(zoomPercent)
}
byId('flow-mode').onchange = renderGraph
byId('flow-example').onclick = () => {
  const version = item(baseline() ? 'variant' : 'baseline', '消息归档 · 路径示例', '', baseline() ?? '')
  version.flow = exampleFlow()
  project.items.push(version); persist(); render(version.id)
}
function render(target, source) {
  const versions = project.items.filter(entry => entry.kind !== 'reference')
  options('right', versions, target ?? versions.at(-1)?.id)
  const current = selected()
  options('left', project.items, source ?? current?.parent)
  preview('source', find(byId('left').value))
  renderGraph()
  byId('name').value = byId('title').textContent = project.name
  byId('goal').value = project.goal
  byId('scenes').value = project.scenes.join('\n')
  byId('phase').textContent = project.events.some(entry => entry.type === 'final' && entry.target === current?.id) ? '已定稿' : baseline() ? '方案评审' : '复刻验收'
  byId('variant').disabled = !baseline()
  byId('approve').disabled = !current || (current.kind === 'variant' && baseline() !== current.parent)
  byId('approve').textContent = current?.kind === 'variant' ? '定稿此方案' : '确认复刻基线'
  byId('comment').disabled = !current
  byId('checks').replaceChildren(...project.scenes.map(scene => {
    const label = document.createElement('label')
    const check = document.createElement('input')
    check.type = 'checkbox'
    label.append(check, ` ${scene}`)
    return label
  }))
  historyView()
}
function historyView() {
  byId('history').replaceChildren(...project.events.toReversed().map(entry => {
    const line = document.createElement('li')
    const action = { comment: '批注', baseline: '确认基线', final: '定稿' }[entry.type]
    line.textContent = `${new Date(entry.time).toLocaleString()} · ${find(entry.target).name} · ${action} — ${entry.text}`
    if (entry.scenes.length) line.append(`（已验收：${entry.scenes.join('、')}）`)
    return line
  }))
}
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function validate(data) {
  const strings = list => Array.isArray(list) && list.every(value => typeof value === 'string')
  if (data?.format !== 'artihub/1' || !strings([data.name, data.goal]) || !strings(data.scenes) || !Array.isArray(data.items) || !Array.isArray(data.events)) return false
  const kinds = new Map()
  for (const entry of data.items) {
    if (!entry || !strings([entry.id, entry.name, entry.content, entry.parent]) || kinds.has(entry.id) || !['baseline', 'variant', 'reference'].includes(entry.kind)) return false
    if (entry.kind === 'variant' && kinds.get(entry.parent) !== 'baseline') return false
    if (entry.kind === 'reference' && !/^data:image\/(png|jpeg|webp);base64,/.test(entry.content)) return false
    kinds.set(entry.id, entry.kind)
    if (entry.flow) layers(entry.flow)
  }
  return data.events.every(entry => entry && ['comment', 'baseline', 'final'].includes(entry.type) && kinds.has(entry.target) && strings([entry.time, entry.text]) && strings(entry.scenes))
}
function pick(accept, handle) {
  const file = byId('file')
  file.value = ''; file.accept = accept
  file.onchange = async () => {
    try { if (file.files[0]) await handle(file.files[0]) }
    catch (error) { status(`导入失败：${error.message}`) }
  }
  file.click()
}
byId('left').onchange = () => preview('source', find(byId('left').value))
byId('right').onchange = () => render(selected().id, selected().parent || byId('left').value)
byId('width').onchange = () => { preview('source', find(byId('left').value)); preview('review', selected()) }
byId('save').onclick = () => {
  project.name = byId('name').value.trim() || '未命名项目'
  project.goal = byId('goal').value.trim()
  project.scenes = byId('scenes').value.split('\n').map(line => line.trim()).filter(Boolean)
  persist(); render(selected()?.id, byId('left').value); status('需求已保存')
}
byId('task').onclick = () => {
  byId('save').click()
  const instruction = baseline() ? '以已确认的基线 HTML 为起点，制作候选方案，逐条回应批注。' : '根据参考图、页面链接和操作记录复刻现有流程，标出未验证的状态。'
  download('artihub-agent-task.json', JSON.stringify({ instruction: instruction + ' 列出功能涉及的入口、分支、异常和终点，按 flowExample 的格式输出路径 JSON。页面节点提供可独立运行的 html，流程步骤提供标题和可选的 description。给跳转控件加 data-go="目标节点id"，并在 edges 写出同一条边。重试可展开为新状态。', flowExample: exampleFlow(), approvedBaseline: baseline() ?? null, project }, null, 2), 'application/json')
}
byId('export').onclick = () => download('artihub-project.json', JSON.stringify(project), 'application/json')
byId('new').onclick = () => {
  if (!confirm('开始新项目会替换当前工作区。请先导出需要保留的项目。')) return
  project = empty(); persist(); render(); byId('brief').open = true; status('已创建项目')
}
byId('restore').onclick = () => pick('.json', async file => {
  const data = JSON.parse(await file.text())
  if (!validate(data)) throw Error('项目格式无效')
  if (!confirm('用导入的项目替换当前工作区？')) return
  project = data; persist(); render(); status('项目已恢复')
})
byId('reference').onclick = () => pick('image/png,image/jpeg,image/webp', async file => {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error('请选择 PNG、JPEG 或 WebP')
  const content = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file)
  })
  const ref = item('reference', file.name, content)
  project.items.push(ref); persist(); render(selected()?.id, ref.id); status('参考图已添加')
})
for (const kind of ['baseline', 'variant']) {
  byId(kind).onclick = () => pick('.html,.htm,.json', async file => {
    const content = await file.text()
    const version = item(kind, `${project.items.length + 1} · ${file.name}`, content, kind === 'variant' ? baseline() : '')
    if (/\.json$/i.test(file.name)) {
      version.flow = JSON.parse(content)
      layers(version.flow)
      version.content = ''
    }
    project.items.push(version); persist(); render(version.id, version.parent || byId('left').value); status('已添加新版本')
  })
}
byId('comment').onclick = () => {
  const text = byId('note').value.trim()
  if (!text) return status('请填写批注')
  const node = selected().flow?.nodes.find(candidate => candidate.id === activeNode)
  project.events.push(event('comment', selected().id, node ? `${node.title} · ${text}` : text)); persist(); historyView(); byId('note').value = ''; status('批注已保存')
}
byId('approve').onclick = () => {
  if (!project.scenes.length || byId('checks').querySelector('input:not(:checked)')) return status('请先设置验收场景，并逐项勾选已核对的行为')
  const current = selected()
  const decision = event(current.kind === 'baseline' ? 'baseline' : 'final', current.id, byId('note').value.trim() || '验收通过', [...project.scenes])
  decision.reference = byId('left').value
  decision.viewport = byId('review').firstElementChild?.getBoundingClientRect().width
  project.events.push(decision); persist(); render(current.id, decision.reference); byId('note').value = ''; status('决定已记录')
}
render()
