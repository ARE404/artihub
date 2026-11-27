import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const assets = new Map([['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']], ['/style.css', ['style.css', 'text/css']]])
assets.set('/flow.js', ['flow.js', 'text/javascript'])
const server = createServer(async (request, response) => {
  const asset = assets.get(request.url)
  if (!asset) return response.writeHead(404).end()
  try {
    const body = await readFile(new URL(asset[0], import.meta.url))
    response.writeHead(200, { 'Content-Type': `${asset[1]}; charset=utf-8`, 'Cache-Control': 'no-store' }).end(body)
  } catch {
    response.writeHead(500).end()
  }
})
server.listen(Number(process.env.PORT ?? 4178), '127.0.0.1', () => console.log(`Artihub  http://127.0.0.1:${server.address().port}`))
