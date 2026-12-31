import type { VaultScope } from '../core'
import type { AssetEntry } from '../assetTypes'
import { pickAssetDisplayName } from '../assetDisplayName'
import { buildCleanDownloadFileName, triggerUrlDownload } from '../downloads'
import type { HyperCortexGateway } from '../gateway'

export function buildAssetDownloadFileName(
  asset: Pick<AssetEntry, 'displayName' | 'sourceName' | 'fileName' | 'ext'>,
): string {
  const displayName = pickAssetDisplayName({
    explicitName: asset.displayName,
    indexName: asset.sourceName || asset.fileName,
    ext: asset.ext,
  })
  return buildCleanDownloadFileName(displayName, asset.ext, '附件')
}

export async function downloadAsset(input: {
  gateway: Pick<HyperCortexGateway, 'assets' | 'downloads'>
  scope: VaultScope
  asset: Pick<AssetEntry, 'assetId' | 'ext' | 'size' | 'displayName' | 'sourceName' | 'fileName'>
  blobUrl?: string
}): Promise<{ fileName: string; bytesSize: number | null }> {
  const { gateway, scope, asset } = input
  const resolvedBlobUrl =
    input.blobUrl || (await gateway.assets.getAssetBlobUrl(scope, asset.assetId, asset.ext))
  const fileName = buildAssetDownloadFileName(asset)
  return triggerUrlDownload({
    url: resolvedBlobUrl,
    fileName,
    bytesSize: asset.size > 0 ? asset.size : null,
    downloads: gateway.downloads,
  })
}
