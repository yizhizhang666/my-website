import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApplicationServer } from './app-server'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
await access(join(projectRoot, 'dist', 'index.html'))
const portText = process.env.PORT ?? '10000'
const port = Number(portText)
if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}
const server = createApplicationServer(projectRoot)
server.listen(port, '0.0.0.0', () => console.log(`Web service listening on port ${port}`))
server.on('error', error => { console.error(error.message); process.exitCode = 1 })
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0))
    server.closeIdleConnections()
    setTimeout(() => { server.closeAllConnections(); process.exit(0) }, 10_000).unref()
  })
}
