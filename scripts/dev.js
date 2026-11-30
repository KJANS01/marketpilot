import { spawn } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const processes = [
  spawn(process.execPath, ['server/index.js'], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0'], { cwd: root, stdio: 'inherit' }),
]

let stopping = false
function stopChildren(exitCode = 0) {
  if (stopping) return
  stopping = true
  for (const child of processes) {
    if (child.exitCode === null) child.kill('SIGTERM')
  }
  setTimeout(() => process.exit(exitCode), 100).unref()
}

for (const child of processes) {
  child.on('error', () => stopChildren(1))
  child.on('exit', (code) => {
    if (!stopping) stopChildren(code || 0)
  })
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stopChildren(0))
}
