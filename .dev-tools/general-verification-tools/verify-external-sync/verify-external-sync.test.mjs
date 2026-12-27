import assert from 'node:assert/strict'
import test from 'node:test'
import { parseArgs } from './run.mjs'

test('verify-external-sync: parseArgs handles defaults, binary overrides, and rejects invalid arguments', () => {
  assert.deepEqual(parseArgs([]), { backendExe: '', hypExe: '', help: false })
  assert.deepEqual(parseArgs(['--backend-exe', 'backend.exe', '--hyp-exe', 'hyp.exe']), {
    backendExe: 'backend.exe',
    hypExe: 'hyp.exe',
    help: false,
  })
  assert.deepEqual(parseArgs(['--help']), { backendExe: '', hypExe: '', help: true })
  assert.throws(() => parseArgs(['--backend-exe']), /缺少取值/)
  assert.throws(() => parseArgs(['--hyp-exe']), /缺少取值/)
  assert.throws(() => parseArgs(['--unknown']), /未知参数/)
})
