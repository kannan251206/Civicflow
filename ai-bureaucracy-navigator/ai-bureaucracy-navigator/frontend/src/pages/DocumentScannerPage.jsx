import { useRef, useState } from 'react'
import { UploadCloud, CheckCircle2, AlertTriangle, XCircle, RefreshCcw, Trash2, AlertCircle } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { useLanguage } from '@/context/LanguageContext'
import { useAppData } from '@/context/AppDataContext'

function StatusIcon({ status }) {
  if (status === 'found') return <CheckCircle2 size={16} className="text-good-500" />
  if (status === 'low_quality') return <AlertTriangle size={16} className="text-warn-500" />
  return <XCircle size={16} className="text-bad-500" />
}

export function DocumentScannerPage() {
  const { t, lang } = useLanguage()
  const { documents, scanDocument, rescanDocument, removeDocument } = useAppData()
  const inputRef = useRef(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState(null)

  const handleFiles = async (files) => {
    if (!files || files.length === 0) return
    setScanning(true)
    setError(null)
    try {
      await scanDocument(files[0])
    } catch (err) {
      setError(err.message || 'Failed to scan document.')
    } finally {
      setScanning(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const handleRescan = async (id) => {
    setScanning(true)
    setError(null)
    try {
      await rescanDocument(id)
    } catch (err) {
      setError(err.message || 'Failed to rescan document.')
    } finally {
      setScanning(false)
    }
  }

  const handleRemove = async (id) => {
    setError(null)
    try {
      await removeDocument(id)
    } catch (err) {
      setError(err.message || 'Failed to remove document.')
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-xl font-bold text-ink">{t('document_quality_check')}</h1>
        <p className="text-sm text-ink-soft">
          We check that expected fields are present and legible. This does not verify legal authenticity.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card
        className="cursor-pointer border-2 border-dashed border-line bg-canvas/40 text-center"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          handleFiles(e.dataTransfer.files)
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <UploadCloud size={28} className="mx-auto mb-2 text-brand-500" />
        <p className="text-sm font-medium text-ink">{t('upload_document')}</p>
        <p className="text-xs text-ink-soft">PDF, JPG or PNG · drag & drop or click to browse</p>
        {scanning && <p className="mt-3 text-xs font-medium text-brand-600">Scanning & saving to database…</p>}
      </Card>

      <div className="space-y-4">
        {documents.map((doc) => (
          <Card key={doc.id}>
            <CardHeader
              title={
                <span>
                  {doc.detectedType} <span className="text-xs font-normal text-ink-soft">({doc.fileName})</span>
                </span>
              }
              action={
                <Badge tone={doc.overallQuality === 'good' ? 'good' : 'warn'}>
                  {doc.overallQuality === 'good' ? 'Verified fields' : 'Needs attention'}
                </Badge>
              }
            />
            <ul className="mb-4 space-y-2 text-sm">
              {doc.fieldChecks.map((f, i) => (
                <li key={i} className="flex items-center gap-2 text-ink">
                  <StatusIcon status={f.status} /> {f.label?.[lang] || f.label?.en || ''}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<RefreshCcw size={13} />}
                disabled={scanning}
                onClick={() => handleRescan(doc.id)}
              >
                {t('rescan_document')}
              </Button>
              <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => handleRemove(doc.id)}>
                Remove
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
