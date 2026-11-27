export function layers(flow) {
  if (flow?.format !== 'artihub-flow/1' || !Array.isArray(flow.nodes) || !flow.nodes.length || !Array.isArray(flow.edges)) throw Error('路径图需要 nodes 和 edges')
  const remaining = new Map()
  const next = new Map()
  for (const node of flow.nodes) {
    if (!node || typeof node.id !== 'string' || !node.id || remaining.has(node.id) || typeof node.title !== 'string' || !node.title) throw Error('每个节点需要唯一 id 和标题')
    if ([node.html, node.description].some(value => value != null && typeof value !== 'string')) throw Error('节点界面和说明应为文本')
    remaining.set(node.id, 0)
    next.set(node.id, [])
  }
  for (const edge of flow.edges) {
    if (!edge || !remaining.has(edge.from) || !remaining.has(edge.to) || typeof edge.label !== 'string' || !edge.label) throw Error('请检查路径的起点、终点和动作名称')
    next.get(edge.from).push(edge.to)
    remaining.set(edge.to, remaining.get(edge.to) + 1)
  }
  const result = []
  let frontier = [...remaining.keys()].filter(id => !remaining.get(id))
  let count = 0
  while (frontier.length) {
    result.push(frontier)
    count += frontier.length
    const following = []
    for (const id of frontier) for (const dest of next.get(id)) {
      remaining.set(dest, remaining.get(dest) - 1)
      if (!remaining.get(dest)) following.push(dest)
    }
    frontier = following
  }
  if (count !== flow.nodes.length) throw Error('路径含环，请把重试或返回展开为新的状态节点')
  return result
}

const bridge = `<script>document.addEventListener('click',event=>{const link=event.target.closest?.('[data-go]');if(link){event.preventDefault();parent.postMessage({artihubGo:link.dataset.go},'*')}})</script>`
const listeners = new WeakMap()
window.addEventListener('message', event => listeners.get(event.source)?.(event.data?.artihubGo))

export function bindFrame(frame, node, outgoing, navigate) {
  frame.title = node.title
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.srcdoc = node.html + bridge
  listeners.set(frame.contentWindow, dest => {
    if (outgoing.some(edge => edge.to === dest)) navigate(dest)
  })
}

export function exampleFlow() {
  const build = (id, title, text, actions) => ({ id, title, html: `<meta charset="utf-8"><style>body{font:16px/1.6 system-ui;color:#1e4539;margin:24px;background:#fafbf6}small{color:#648270}button{display:block;margin:9px 0;border:1px solid #96ac9b;background:white;color:#254b3c;border-radius:7px;padding:7px 12px;cursor:pointer}</style><small>消息中心</small><h2>${title}</h2><p>${text}</p>${actions.map(([dest,label])=>`<button data-go="${dest}">${label}</button>`).join('')}` })
  const steps = [
    ['inbox','收件箱','待处理消息 · 1 条',[['confirm','归档消息']]],
    ['confirm','确认归档','归档后仍可在历史记录中找到。',[['done','确认归档'],['cancel','取消']]],
    ['done','已归档','消息已移入历史记录。',[['end','完成']]],
    ['cancel','已取消','消息保留在收件箱。',[['end','完成']]],
    ['end','结束操作','本次操作已结束。',[]],
  ]
  const nodes = steps.map(step => step[0] === 'end' ? {id:step[0], title:step[1], description:step[2]} : build(...step))
  return {format:'artihub-flow/1', nodes, edges:steps.flatMap(([from,,,actions])=>actions.map(([to,label])=>({from,to,label})))}
}

export function showGraph(flow, group, mode, active, select, scale = 1) {
  const levels = layers(flow)
  const cards = new Map()
  const nodes = new Map(flow.nodes.map(node => [node.id,node]))
  const board = document.createElement('div')
  board.className = 'flow-board'
  const space = document.createElement('div')
  space.className = 'flow-space'
  space.append(board)
  group.replaceChildren(space)
  board.style.zoom = scale
  function jump(id, animate = true) {
    for (const [key, card] of cards) card.classList.toggle('current', key === id)
    select(id)
    active = id
    center(id, animate)
  }
  function center(id, animate) {
    const card = cards.get(id).getBoundingClientRect()
    const viewport = group.getBoundingClientRect()
    group.scrollTo({
      left: group.scrollLeft + card.left - viewport.left + (card.width - group.clientWidth) / 2,
      top: group.scrollTop + card.top - viewport.top + (card.height - group.clientHeight) / 2,
      behavior: animate && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant',
    })
  }
  for (const level of levels) {
    const column = document.createElement('div')
    column.className = 'flow-column'
    board.append(column)
    for (const id of level) {
      const node = nodes.get(id)
      const outgoing = flow.edges.filter(edge => edge.from === id)
      const card = document.createElement('article')
      card.className = 'flow-card'
      cards.set(id, card)
      column.append(card)
      const title = document.createElement('button')
      title.className = 'node-title'
      title.textContent = node.title
      title.onclick = () => jump(id)
      card.append(title)
      if (node.description) {
        const description = document.createElement('span')
        description.textContent = node.description
        card.append(description)
      }
      if (mode === 'ui' && node.html?.trim()) {
        const frame = document.createElement('iframe')
        card.append(frame)
        bindFrame(frame, node, outgoing, jump)
      }
      for (const edge of outgoing) {
        const action = document.createElement('button')
        action.className = 'edge'
        action.textContent = `${edge.label} → ${nodes.get(edge.to).title}`
        action.onclick = () => jump(edge.to)
        card.append(action)
      }
    }
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  board.prepend(svg)
  const draw = () => {
    const origin = board.getBoundingClientRect()
    svg.setAttribute('viewBox', `0 0 ${origin.width} ${origin.height}`)
    svg.replaceChildren(...flow.edges.map(edge => {
      const start = cards.get(edge.from).getBoundingClientRect()
      const end = cards.get(edge.to).getBoundingClientRect()
      const left = start.right - origin.left
      const right = end.left - origin.left
      const top = start.top + start.height / 2 - origin.top
      const bottom = end.top + end.height / 2 - origin.top
      const middle = (left + right) / 2
      const path = document.createElementNS(svg.namespaceURI, 'path')
      path.setAttribute('d', `M${left},${top} C${middle},${top} ${middle},${bottom} ${right},${bottom} m-5,-3 l5,3 -5,3`)
      return path
    }))
  }
  draw()
  jump(cards.has(active) ? active : levels[0][0], false)
  return { jump, zoom(value) {
    board.style.zoom = value
    draw()
    center(active, false)
  } }
}
