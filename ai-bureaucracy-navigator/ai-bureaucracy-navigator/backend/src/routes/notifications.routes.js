import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { ApiError } from '../middleware/errorHandler.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const notificationsRouter = Router()
notificationsRouter.use(requireAuth)

function formatNotification(row) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    category: row.category,
    priority: row.priority,
    link: row.link || undefined,
    actionLabel: row.action_label || undefined,
    read: row.is_read,
    timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  }
}

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100',
      [req.userId],
    )
    return res.json({ notifications: rows.map(formatNotification) })
  }),
)

const createSchema = z.object({
  title: z.string().min(1),
  message: z.string().min(1),
  category: z.string().default('application'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  link: z.string().optional(),
  actionLabel: z.string().optional(),
})

notificationsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) throw new ApiError(400, 'Invalid notification payload')

    const { title, message, category, priority, link, actionLabel } = parsed.data
    const [row] = await query(
      `INSERT INTO notifications (user_id, title, message, category, priority, link, action_label)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [req.userId, title, message, category, priority, link ?? null, actionLabel ?? null],
    )
    return res.status(201).json({ notification: formatNotification(row) })
  }),
)

notificationsRouter.patch(
  '/read-all',
  asyncHandler(async (req, res) => {
    await query('UPDATE notifications SET is_read = true WHERE user_id = $1', [req.userId])
    return res.json({ ok: true })
  }),
)

notificationsRouter.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const [row] = await query(
      'UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2 RETURNING *',
      [req.params.id, req.userId],
    )
    if (!row) throw new ApiError(404, 'Notification not found')
    return res.json({ notification: formatNotification(row) })
  }),
)

notificationsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const rows = await query(
      'DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.userId],
    )
    if (rows.length === 0) throw new ApiError(404, 'Notification not found')
    return res.status(204).send()
  }),
)

notificationsRouter.delete(
  '/',
  asyncHandler(async (req, res) => {
    await query('DELETE FROM notifications WHERE user_id = $1', [req.userId])
    return res.status(204).send()
  }),
)
