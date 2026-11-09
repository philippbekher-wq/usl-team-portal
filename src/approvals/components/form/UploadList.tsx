import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { AlertTriangle, CheckCircle2, FileText, Loader2, RotateCw, UploadCloud, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { MAX_FILE_BYTES } from '@/approvals/lib/rules'
import type { UploadItem } from '@/approvals/lib/useStagedUploads'
import { cn } from '@/lib/utils'

const formatBytes = (bytes: number) => {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

export const MAX_FILE_LABEL = formatBytes(MAX_FILE_BYTES).replace('.0', '')

export function DropZone({
  id,
  onFiles,
  multiple = true,
  accept,
  invalid,
  children,
}: {
  id: string
  onFiles: (files: File[]) => void
  multiple?: boolean
  accept?: string
  invalid?: boolean
  children?: React.ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    const dropped = [...event.dataTransfer.files]
    if (dropped.length) onFiles(multiple ? dropped : dropped.slice(0, 1))
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onFiles([...(event.target.files ?? [])])
    event.target.value = '' // lets the same file be picked again after removing it
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center transition-smooth',
        dragging ? 'border-accent bg-accent/5' : 'bg-secondary/30',
        invalid && !dragging && 'border-destructive/50',
      )}
    >
      <UploadCloud className="h-6 w-6 text-muted-foreground" />
      <div className="text-sm">
        <span className="text-muted-foreground">Drag and drop, or </span>
        <Button type="button" variant="link" className="h-auto p-0" onClick={() => input.current?.click()}>
          choose {multiple ? 'files' : 'a file'}
        </Button>
      </div>
      {children}
      <input
        id={id}
        ref={input}
        type="file"
        multiple={multiple}
        accept={accept}
        onChange={handleChange}
        className="sr-only"
        tabIndex={-1}
      />
    </div>
  )
}

export function UploadRow({
  item,
  onRemove,
  onRetry,
}: {
  item: UploadItem
  onRemove: () => void
  onRetry: () => void
}) {
  return (
    <li className="rounded-xl border bg-card p-3 animate-in fade-in-0 duration-200">
      <div className="flex items-center gap-3">
        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.name}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatBytes(item.size)}
            {item.status === 'uploading' && ` · ${Math.round(item.progress * 100)}%`}
          </p>
        </div>
        {item.status === 'uploading' && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-label="Uploading" />}
        {item.status === 'done' && !item.unsupported && (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" aria-label="Uploaded" />
        )}
        {item.status === 'done' && item.unsupported && (
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-label="Uploaded, unsupported file type" />
        )}
        {item.status === 'failed' && (
          <Button type="button" variant="ghost" size="sm" onClick={onRetry}>
            <RotateCw />
            Retry
          </Button>
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${item.name}`}
          className="shrink-0 rounded-md p-1 text-muted-foreground transition-smooth hover:bg-secondary hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {item.status === 'uploading' && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-300 ease-smooth"
            style={{ width: `${Math.round(item.progress * 100)}%` }}
          />
        </div>
      )}
      {item.status === 'too_large' && (
        <p className="mt-2 text-sm text-destructive">
          This file is over the {MAX_FILE_LABEL} upload limit. Remove it and paste a share link instead.
        </p>
      )}
      {item.status === 'failed' && (
        <p className="mt-2 text-sm text-destructive">The upload failed. Retry it, or remove it and paste a share link.</p>
      )}
    </li>
  )
}
