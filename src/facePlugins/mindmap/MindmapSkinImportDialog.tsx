import * as React from 'react'
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded'
import FileUploadRoundedIcon from '@mui/icons-material/FileUploadRounded'
import PlaylistAddCheckRoundedIcon from '@mui/icons-material/PlaylistAddCheckRounded'
import { Box, Button, Checkbox, Dialog, DialogContent, DialogTitle, FormControlLabel, IconButton, Typography } from '@mui/material'

import type { HyperCortexColorPreset } from '../../ui/colorPresetTypes'
import { MindmapSkinMiniDiagram } from './MindmapSkinMiniDiagram'
import {
  MAX_CUSTOM_MINDMAP_SKIN_JSON_BYTES,
  MINDMAP_SKIN_IMPORT_TEMPLATE_JSON,
  validateAndParseCustomMindmapSkin,
  type CustomMindmapSkinRecordV1,
  type MindmapSkinImportResult,
} from './mindmapSkinImport'
import { getMindmapSkinPreview } from './mindmapSkins'
import { buildMindmapSurfacePalette, hexToRgba } from './mindmapTheme'

export type MindmapSkinImportDialogProps = {
  open: boolean
  activeTheme: string
  colorPreset: HyperCortexColorPreset
  existingSkins: readonly CustomMindmapSkinRecordV1[]
  onImport: (record: CustomMindmapSkinRecordV1) => void
  onClose: () => void
}

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return await file.text()
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error || new Error('读取文件失败'))
    reader.readAsText(file)
  })
}

/**
 * 外部导入自定义导图皮肤弹窗：
 * - 遵守定高单栏内滚与无底部栏规范，主动作（校验 / 导入并应用 / 关闭）统一收口于顶部栏；
 * - 支持选择本地 .json 文件或直接粘贴 JSON 文本、手填名称、独立校验并实时预览，以及导入前强制自动校验。
 */
export function MindmapSkinImportDialog(props: MindmapSkinImportDialogProps): React.ReactNode {
  const { open, activeTheme, colorPreset, existingSkins, onImport, onClose } = props
  const [nameInput, setNameInput] = React.useState('')
  const [rawJson, setRawJson] = React.useState('')
  const [loadedFileName, setLoadedFileName] = React.useState('')
  const [allowOverwrite, setAllowOverwrite] = React.useState(false)
  const [copiedTemplate, setCopiedTemplate] = React.useState(false)
  const [validation, setValidation] = React.useState<MindmapSkinImportResult | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const palette = buildMindmapSurfacePalette(activeTheme, colorPreset)

  const runValidation = React.useCallback(
    (override?: { rawJson?: string; nameOverride?: string; allowOverwrite?: boolean }): MindmapSkinImportResult => {
      const result = validateAndParseCustomMindmapSkin({
        rawJson: override?.rawJson ?? rawJson,
        nameOverride: override?.nameOverride ?? nameInput,
        existingSkins,
        allowOverwrite: override?.allowOverwrite ?? allowOverwrite,
      })
      setValidation(result)
      return result
    },
    [allowOverwrite, existingSkins, nameInput, rawJson],
  )

  const handleValidateClick = React.useCallback(() => {
    runValidation()
  }, [runValidation])

  const handleSubmitClick = React.useCallback(() => {
    // 无论此前是否点过「校验」或改过内容，导入动作一律强制重新执行完整校验。
    const result = runValidation()
    if (!result.ok) return
    onImport(result.record)
  }, [onImport, runValidation])

  const handleFillTemplate = React.useCallback(() => {
    setRawJson(MINDMAP_SKIN_IMPORT_TEMPLATE_JSON)
    setLoadedFileName('')
    setCopiedTemplate(false)
    setAllowOverwrite(false)
    runValidation({ rawJson: MINDMAP_SKIN_IMPORT_TEMPLATE_JSON, allowOverwrite: false })
  }, [runValidation])

  const handleCopyTemplate = React.useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(MINDMAP_SKIN_IMPORT_TEMPLATE_JSON).then(() => {
        setCopiedTemplate(true)
      }).catch(() => {})
    }
  }, [])

  const handleFileChange = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      setCopiedTemplate(false)
      setLoadedFileName(file.name)
      setAllowOverwrite(false)
      if (file.size > MAX_CUSTOM_MINDMAP_SKIN_JSON_BYTES) {
        setValidation({
          ok: false,
          errors: [
            {
              path: 'file',
              message: `所选文件「${file.name}」超过 64 KB 上限（当前约 ${Math.ceil(file.size / 1024)} KB）`,
            },
          ],
        })
        return
      }
      try {
        const text = await readFileAsText(file)
        setRawJson(text)
        runValidation({ rawJson: text, allowOverwrite: false })
      } catch (err: any) {
        setValidation({
          ok: false,
          errors: [{ path: 'file', message: `读取文件失败：${String(err?.message || '未知错误')}` }],
        })
      }
    },
    [runValidation],
  )

  const handleOverwriteToggle = React.useCallback(
    (checked: boolean) => {
      setAllowOverwrite(checked)
      if (validation) {
        runValidation({ allowOverwrite: checked })
      }
    },
    [runValidation, validation],
  )

  const surfaceBorder = hexToRgba(palette.titleColor, palette.dark ? 0.14 : 0.12)
  const previewSpec = validation?.ok ? getMindmapSkinPreview(validation.previewDefinition, colorPreset) : null

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      PaperProps={{
        'data-mindmap-skin-import-dialog': '1',
        sx: {
          width: 'min(680px, calc(100vw - 32px))',
          height: 'min(640px, calc(100vh - 56px))',
          borderRadius: 3,
          bgcolor: palette.dark ? palette.canvasBg : palette.headerBg,
          color: palette.titleColor,
          boxShadow: palette.dark
            ? '0 24px 64px rgba(0, 0, 0, 0.56), 0 0 0 1px rgba(255, 255, 255, 0.08)'
            : `0 24px 56px ${palette.headerShadow}`,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        },
      } as Record<string, unknown>}
    >
      {/* 定高弹窗顶部栏：标题 + 主动作（校验 / 导入并应用 / 关闭）统一收口，取消底部栏 */}
      <DialogTitle
        sx={{
          flex: '0 0 auto',
          px: 2.5,
          py: 1.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          bgcolor: palette.headerBg,
          borderBottom: `1px solid ${surfaceBorder}`,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 16, fontWeight: 800, color: palette.titleColor, lineHeight: 1.25 }}>
            导入自定义导图皮肤
          </Typography>
          <Typography sx={{ mt: 0.25, fontSize: 11.5, color: palette.toolbarTextColor }}>
            支持选择本地 JSON 文件或直接粘贴 · 纯色扁平校验（严禁渐变色）
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: '0 0 auto' }}>
          <Button
            size="small"
            variant="outlined"
            data-skin-import-validate="1"
            startIcon={<PlaylistAddCheckRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={handleValidateClick}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: 12.5,
              borderRadius: 2,
              borderColor: surfaceBorder,
              color: palette.titleColor,
              '&:hover': { borderColor: palette.activeColor, bgcolor: palette.activeBg },
            }}
          >
            校验
          </Button>
          <Button
            size="small"
            variant="contained"
            disableElevation
            data-skin-import-submit="1"
            onClick={handleSubmitClick}
            sx={{
              textTransform: 'none',
              fontWeight: 700,
              fontSize: 12.5,
              borderRadius: 2,
              bgcolor: palette.activeColor,
              color: palette.dark ? '#111111' : '#ffffff',
              '&:hover': { bgcolor: palette.activeColor, opacity: 0.92 },
            }}
          >
            导入并应用
          </Button>
          <IconButton
            size="small"
            aria-label="关闭导入皮肤弹窗"
            onClick={onClose}
            sx={{ color: palette.iconColor, '&:hover': { bgcolor: palette.iconHoverBg, color: palette.iconHoverColor } }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      </DialogTitle>

      {/* 单栏内容内滚区 */}
      <DialogContent
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          px: 2.5,
          py: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.75,
        }}
      >
        {/* 名称输入与文件/模板工具条 */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: palette.titleColor }}>
            皮肤名称
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Box
              component="input"
              type="text"
              aria-label="皮肤名称"
              value={nameInput}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                setNameInput(e.target.value)
                setCopiedTemplate(false)
              }}
              placeholder="输入皮肤名称（留空则读取 JSON 内 name 字段，最多 24 字）"
              sx={{
                flex: '1 1 240px',
                minWidth: 0,
                px: 1.5,
                py: 0.9,
                borderRadius: 2,
                border: `1px solid ${surfaceBorder}`,
                bgcolor: palette.inputBg,
                color: palette.titleColor,
                fontSize: 13,
                fontFamily: 'inherit',
                outline: 'none',
                '&:focus': { borderColor: palette.activeColor },
              }}
            />

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              data-skin-import-file="1"
              onChange={e => void handleFileChange(e)}
              style={{ display: 'none' }}
            />
            <Button
              size="small"
              variant="text"
              startIcon={<FileUploadRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={() => fileInputRef.current?.click()}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                fontSize: 12,
                borderRadius: 2,
                px: 1.25,
                bgcolor: palette.chipBg,
                color: palette.titleColor,
                '&:hover': { bgcolor: palette.titleHoverBg },
              }}
            >
              选择 JSON 文件
            </Button>
            <Button
              size="small"
              variant="text"
              onClick={handleFillTemplate}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                fontSize: 12,
                borderRadius: 2,
                px: 1.15,
                bgcolor: palette.chipBg,
                color: palette.toolbarTextColor,
                '&:hover': { bgcolor: palette.titleHoverBg, color: palette.titleColor },
              }}
            >
              填入示例
            </Button>
            <Button
              size="small"
              variant="text"
              startIcon={<ContentCopyRoundedIcon sx={{ fontSize: 14 }} />}
              onClick={handleCopyTemplate}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                fontSize: 12,
                borderRadius: 2,
                px: 1.15,
                bgcolor: palette.chipBg,
                color: copiedTemplate ? palette.activeColor : palette.toolbarTextColor,
                '&:hover': { bgcolor: palette.titleHoverBg, color: palette.titleColor },
              }}
            >
              {copiedTemplate ? '已复制模板' : '复制模板'}
            </Button>
          </Box>
          {loadedFileName ? (
            <Typography sx={{ fontSize: 11.5, color: palette.activeColor, fontWeight: 600 }}>
              已载入文件：{loadedFileName}
            </Typography>
          ) : null}
        </Box>

        {/* JSON 文本编辑区 */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: palette.titleColor }}>
              皮肤 JSON 内容
            </Typography>
            {rawJson ? (
              <Button
                size="small"
                variant="text"
                onClick={() => {
                  setRawJson('')
                  setLoadedFileName('')
                  setValidation(null)
                }}
                sx={{
                  textTransform: 'none',
                  fontSize: 11.5,
                  minWidth: 0,
                  px: 0.75,
                  py: 0.15,
                  color: palette.toolbarTextColor,
                }}
              >
                清空
              </Button>
            ) : null}
          </Box>
          <Box
            component="textarea"
            aria-label="皮肤 JSON 内容"
            value={rawJson}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
              setRawJson(e.target.value)
              setCopiedTemplate(false)
            }}
            placeholder={'粘贴完整皮肤 JSON，或点击上方「选择 JSON 文件」/「填入示例」…'}
            spellCheck={false}
            sx={{
              width: '100%',
              minHeight: 215,
              resize: 'vertical',
              p: 1.5,
              borderRadius: 2,
              border: `1px solid ${surfaceBorder}`,
              bgcolor: palette.inputBg,
              color: palette.titleColor,
              fontSize: 12.5,
              lineHeight: 1.55,
              fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
              outline: 'none',
              '&:focus': { borderColor: palette.activeColor },
            }}
          />
        </Box>

        {/* 校验错误列表与同名覆盖开关 */}
        {validation && !validation.ok ? (
          <Box
            data-skin-import-errors="1"
            sx={{
              p: 1.5,
              borderRadius: 2,
              bgcolor: palette.dark ? 'rgba(239, 68, 68, 0.14)' : 'rgba(220, 38, 38, 0.08)',
              border: `1px solid ${palette.dark ? 'rgba(248, 113, 113, 0.35)' : 'rgba(220, 38, 38, 0.25)'}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 0.75,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <ErrorOutlineRoundedIcon sx={{ fontSize: 17, color: palette.dark ? '#fca5a5' : '#b91c1c' }} />
              <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: palette.dark ? '#fca5a5' : '#b91c1c' }}>
                校验未通过（共 {validation.errors.length} 项问题，请修正后再导入）
              </Typography>
            </Box>
            <Box component="ul" sx={{ m: 0, pl: 2.25, display: 'flex', flexDirection: 'column', gap: 0.45 }}>
              {validation.errors.map((err, idx) => (
                <Box component="li" key={`${err.path}-${idx}`} sx={{ fontSize: 12, lineHeight: 1.45, color: palette.titleColor }}>
                  <Box
                    component="span"
                    sx={{
                      mr: 0.75,
                      px: 0.65,
                      py: 0.1,
                      borderRadius: 1,
                      fontSize: 11,
                      fontFamily: '"JetBrains Mono", Consolas, monospace',
                      bgcolor: palette.chipBg,
                      color: palette.dark ? '#fca5a5' : '#991b1b',
                    }}
                  >
                    {err.path}
                  </Box>
                  {err.message}
                </Box>
              ))}
            </Box>
            {validation.duplicateExistingId ? (
              <FormControlLabel
                sx={{ mt: 0.25, ml: 0 }}
                control={
                  <Checkbox
                    size="small"
                    checked={allowOverwrite}
                    onChange={e => handleOverwriteToggle(e.target.checked)}
                    inputProps={{ 'data-skin-import-overwrite': '1' } as React.InputHTMLAttributes<HTMLInputElement>}
                  />
                }
                label={
                  <Typography sx={{ fontSize: 12, fontWeight: 700, color: palette.titleColor }}>
                    覆盖同名自定义皮肤（已使用该皮肤的笔记将同步刷新外观）
                  </Typography>
                }
              />
            ) : null}
          </Box>
        ) : null}

        {/* 校验通过与实时微缩预览 */}
        {validation && validation.ok && previewSpec ? (
          <Box
            data-skin-import-preview="1"
            sx={{
              p: 1.5,
              borderRadius: 2.25,
              bgcolor: palette.chipBg,
              border: `1px solid ${hexToRgba(palette.activeColor, 0.35)}`,
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              flexWrap: 'wrap',
            }}
          >
            <Box
              sx={{
                width: 196,
                flex: '0 0 auto',
                borderRadius: 1.75,
                overflow: 'hidden',
                boxShadow: `inset 0 0 0 1px ${hexToRgba(validation.previewDefinition.dark ? '#ffffff' : '#000000', 0.1)}`,
              }}
            >
              <MindmapSkinMiniDiagram
                skin={validation.previewDefinition}
                preview={previewSpec}
                rainbowLines
                height={96}
                idPrefix="hc-skin-import-preview"
              />
            </Box>
            <Box sx={{ flex: '1 1 200px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                <CheckCircleOutlineRoundedIcon sx={{ fontSize: 17, color: '#16a34a' }} />
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: '#16a34a' }}>
                  校验通过 · 纯色无渐变 · 可直接导入
                </Typography>
              </Box>
              <Typography sx={{ fontSize: 14, fontWeight: 800, color: palette.titleColor }}>
                {validation.record.label}
              </Typography>
              <Typography sx={{ fontSize: 12, color: palette.toolbarTextColor }}>
                {validation.record.tagline} · {validation.record.config.mode === 'dark' ? '深色外观' : '浅色外观'}
              </Typography>
            </Box>
          </Box>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
