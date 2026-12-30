import type { ClipboardGateway } from './types'

export function createClipboardGateway(baseApi: any): ClipboardGateway {
  const base = baseApi || {}
  const hasNativeWrite = typeof base?.host?.writeClipboardText === 'function'
  const hasNativeRead = typeof base?.host?.readClipboardText === 'function'
  return {
    async writeText(text: string) {
      const s = String(text ?? '')
      if (hasNativeWrite) return base.host.writeClipboardText(s)
      if (navigator?.clipboard?.writeText) return navigator.clipboard.writeText(s)
      throw new Error('剪贴板写入能力不可用')
    },
    ...(hasNativeRead
      ? {
          async readText(): Promise<string> {
            return String((await base.host.readClipboardText()) ?? '')
          },
        }
      : {}),
  }
}
