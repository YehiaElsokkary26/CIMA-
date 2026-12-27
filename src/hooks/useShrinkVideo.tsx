import { useCallback, useState } from 'react'
import ShrinkDialog from '@/components/klaket/ShrinkDialog'
import { uploadLimitMB } from '@/lib/storage'

interface Pick {
  file: File
  limitMB: number
  accept: (file: File) => void
}

/**
 * For video pickers. A file under the limit goes straight through; a bigger one
 * opens the dialog, which offers to shrink it first. Render `dialog`.
 */
export function useShrinkVideo() {
  const [pick, setPick] = useState<Pick | null>(null)
  const offer = useCallback((file: File, bucket: 'films' | 'trailers', accept: (file: File) => void) => {
    const limitMB = uploadLimitMB(bucket)
    if (file.size <= limitMB * 1024 * 1024) accept(file)
    else setPick({ file, limitMB, accept })
  }, [])
  const cancel = useCallback(() => setPick(null), [])

  const dialog = pick && (
    <ShrinkDialog
      file={pick.file}
      limitMB={pick.limitMB}
      onCancel={cancel}
      onDone={(smaller) => {
        pick.accept(smaller)
        setPick(null)
      }}
    />
  )
  return { offer, dialog }
}
