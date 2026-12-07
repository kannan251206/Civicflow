import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../middleware/requireAuth.js'
import { ApiError } from '../middleware/errorHandler.js'
import { runOcr } from '../ocr/ocrProvider.js'
import { checkFields, guessDocumentType } from '../ocr/fieldSchemas.js'
import { query } from '../db/pool.js'
import { asyncHandler } from '../middleware/asyncHandler.js'
import {
  uploadObject,
  downloadObject,
  getPresignedUrl,
  deleteObject,
  isObjectStorageConfigured,
} from '../storage/objectStorage.js'

export const documentsRouter = Router()
documentsRouter.use(requireAuth)

const maxSizeMb = Number(process.env.MAX_UPLOAD_MB ?? 10)

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxSizeMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png']
    if (!allowed.includes(file.mimetype)) return cb(new ApiError(400, 'Only PDF, JPG and PNG files are accepted'))
    cb(null, true)
  },
})

async function formatDocument(row) {
  const fieldChecks =
    typeof row.field_checks === 'string' ? JSON.parse(row.field_checks) : row.field_checks || []

  let downloadUrl
  if (row.storage_path && isObjectStorageConfigured()) {
    try {
      downloadUrl = await getPresignedUrl(row.storage_path, 3600)
    } catch {
      downloadUrl = undefined
    }
  }

  return {
    id: row.id,
    userId: row.user_id,
    fileName: row.file_name,
    storageKey: row.storage_path,
    downloadUrl,
    detectedType: row.detected_type,
    fieldChecks,
    overallQuality: row.overall_quality,
    uploadedAt: row.uploaded_at instanceof Date ? row.uploaded_at.toLocaleString() : new Date(row.uploaded_at).toLocaleString(),
  }
}

documentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'SELECT * FROM scanned_documents WHERE user_id = $1 ORDER BY uploaded_at DESC',
      [req.userId],
    )
    const documents = await Promise.all(rows.map(formatDocument))
    return res.json({ documents })
  }),
)

documentsRouter.post(
  '/scan',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'No file uploaded')

    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')
    const objectKey = `documents/${req.userId}/${Date.now()}-${safeName}`

    await uploadObject(objectKey, req.file.buffer, req.file.mimetype)

    const ocrResult = await runOcr(req.file.buffer, req.file.mimetype)
    const detectedType = guessDocumentType(ocrResult.rawText)
    const fieldChecks = checkFields(detectedType)
    const overallQuality = fieldChecks.every((f) => f.status === 'found') ? 'good' : 'needs_rescan'

    const [doc] = await query(
      `INSERT INTO scanned_documents (user_id, file_name, storage_path, detected_type, field_checks, overall_quality)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6) RETURNING *`,
      [req.userId, req.file.originalname, objectKey, detectedType, JSON.stringify(fieldChecks), overallQuality],
    )
    return res.status(201).json({ document: await formatDocument(doc) })
  }),
)

documentsRouter.post(
  '/:id/rescan',
  asyncHandler(async (req, res) => {
    const [existing] = await query(
      'SELECT * FROM scanned_documents WHERE id = $1 AND user_id = $2',
      [req.params.id, req.userId],
    )
    if (!existing) throw new ApiError(404, 'Document not found')

    let fileBuffer = Buffer.alloc(0)
    if (existing.storage_path && isObjectStorageConfigured()) {
      try {
        fileBuffer = await downloadObject(existing.storage_path)
      } catch {
        fileBuffer = Buffer.alloc(0)
      }
    }

    const ocrResult = await runOcr(fileBuffer, 'application/pdf')
    const detectedType = guessDocumentType(ocrResult.rawText)
    const fieldChecks = checkFields(detectedType)
    const overallQuality = fieldChecks.every((f) => f.status === 'found') ? 'good' : 'needs_rescan'

    const [updated] = await query(
      `UPDATE scanned_documents
       SET detected_type = $1,
           field_checks = $2::jsonb,
           overall_quality = $3,
           uploaded_at = now()
       WHERE id = $4 AND user_id = $5
       RETURNING *`,
      [detectedType, JSON.stringify(fieldChecks), overallQuality, req.params.id, req.userId],
    )
    return res.json({ document: await formatDocument(updated) })
  }),
)

documentsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'DELETE FROM scanned_documents WHERE id = $1 AND user_id = $2 RETURNING id, storage_path',
      [req.params.id, req.userId],
    )
    if (rows.length === 0) throw new ApiError(404, 'Document not found')

    const storagePath = rows[0].storage_path
    if (storagePath && isObjectStorageConfigured()) {
      await deleteObject(storagePath).catch(() => { })
    }
    return res.status(204).send()
  }),
)
