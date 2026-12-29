import * as React from 'react'
import { Box, Typography } from '@mui/material'

import type { FaceDeclaration } from '../../facePlugins'

/** 当前笔记没有任何面时的创建引导面板。 */
export function NoteDetailEmptyFacesStage(props: {
  declarations: readonly FaceDeclaration[]
  onCreateFace: (kind: string) => void
}): React.ReactNode {
  return (
    <Box
      sx={{
        mt: 0.5,
        px: 2,
        py: 5,
        borderRadius: 3,
        bgcolor: 'rgba(15,23,42,.035)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 2,
      }}
    >
      <Typography sx={{ fontSize: 14, lineHeight: 1.6, color: 'rgba(0,0,0,.55)' }}>
        当前笔记没有面，请选择创建一个面
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'center' }}>
        {props.declarations.map(declaration => (
          <Box
            key={declaration.kind}
            role="button"
            tabIndex={0}
            onClick={() => props.onCreateFace(declaration.kind)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                props.onCreateFace(declaration.kind)
              }
            }}
            sx={{
              px: 2,
              py: 1,
              borderRadius: 999,
              bgcolor: '#fff',
              boxShadow: '0 1px 2px rgba(0,0,0,.06)',
              fontSize: 13,
              lineHeight: 1,
              fontWeight: 700,
              color: '#111',
              cursor: 'pointer',
              userSelect: 'none',
              '&:hover': { bgcolor: 'rgba(0,0,0,.04)' },
            }}
          >
            {declaration.label}
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/** 未知或未装配面类型的保底提示。 */
export function NoteDetailUnsupportedFaceStage(): React.ReactNode {
  return (
    <Box sx={{ mt: 0.5, px: 2, py: 5, borderRadius: 3, bgcolor: 'rgba(15,23,42,.035)', textAlign: 'center' }}>
      <Typography sx={{ fontSize: 14, lineHeight: 1.6, color: 'rgba(0,0,0,.55)' }}>
        该面的类型暂不支持显示，内容已原样保留
      </Typography>
    </Box>
  )
}
