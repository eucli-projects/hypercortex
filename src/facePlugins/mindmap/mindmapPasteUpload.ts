/** 把新生成的附件占位符块追加到节点文本末尾（保留原有文本，避免覆盖）。 */
export function appendAssetMarkersToNodeText(existingText: string, markerBlock: string): string {
  const markers = String(markerBlock || '').trim()
  if (!markers) return String(existingText || '')
  const current = String(existingText || '').trimEnd()
  if (!current) return markers
  return `${current}\n${markers}`
}
