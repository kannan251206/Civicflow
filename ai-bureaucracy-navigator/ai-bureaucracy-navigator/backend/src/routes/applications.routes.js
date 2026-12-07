import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { ApiError } from '../middleware/errorHandler.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const applicationsRouter = Router()
applicationsRouter.use(requireAuth)

function formatDateOnly(val) {
  if (!val) return new Date().toISOString().slice(0, 10)
  if (val instanceof Date) return val.toISOString().slice(0, 10)
  return String(val).slice(0, 10)
}

function formatApplication(row) {
  return {
    id: row.id,
    userId: row.user_id,
    serviceId: row.service_id,
    applicationRef: row.application_ref,
    status: row.status,
    currentStepIndex: row.current_step_index,
    dateStarted: formatDateOnly(row.date_started),
    lastUpdated: formatDateOnly(row.last_updated),
  }
}

applicationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'SELECT * FROM applications WHERE user_id = $1 ORDER BY last_updated DESC',
      [req.userId],
    )
    return res.json({ applications: rows.map(formatApplication) })
  }),
)

const startSchema = z.object({ serviceId: z.string().min(1) })

applicationsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = startSchema.safeParse(req.body)
    if (!parsed.success) throw new ApiError(400, 'serviceId is required')

    const { serviceId } = parsed.data

    // Return existing application if user already started this service
    const existing = await query(
      'SELECT * FROM applications WHERE user_id = $1 AND service_id = $2 LIMIT 1',
      [req.userId, serviceId],
    )
    if (existing.length > 0) {
      return res.json({ application: formatApplication(existing[0]) })
    }

    // Ensure service exists in gov_services
    const svc = await query('SELECT id FROM gov_services WHERE id = $1', [serviceId])
    if (svc.length === 0) {
      throw new ApiError(404, `Government service "${serviceId}" not found`)
    }

    const ref = `APP-${serviceId.toUpperCase()}-${Date.now().toString().slice(-6)}`
    const [app] = await query(
      `INSERT INTO applications (user_id, service_id, application_ref)
       VALUES ($1, $2, $3) RETURNING *`,
      [req.userId, serviceId, ref],
    )
    return res.status(201).json({ application: formatApplication(app) })
  }),
)

const advanceSchema = z.object({
  currentStepIndex: z.number().int().min(0),
  status: z.enum(['not_started', 'documents_pending', 'submitted', 'in_progress', 'completed']).optional(),
})

applicationsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = advanceSchema.safeParse(req.body)
    if (!parsed.success) throw new ApiError(400, 'Invalid update payload')

    const [app] = await query(
      `UPDATE applications
       SET current_step_index = $1,
           status = COALESCE($2, status),
           last_updated = now()
       WHERE id = $3 AND user_id = $4
       RETURNING *`,
      [parsed.data.currentStepIndex, parsed.data.status ?? null, req.params.id, req.userId],
    )
    if (!app) throw new ApiError(404, 'Application not found')

    return res.json({ application: formatApplication(app) })
  }),
)

applicationsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'DELETE FROM applications WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.userId],
    )
    if (rows.length === 0) throw new ApiError(404, 'Application not found')

    return res.status(204).send()
  }),
)
