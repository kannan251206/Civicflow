export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message })
  }

  console.error(err)

  const msg = err?.message || ''
  if (msg.includes('DATABASE_URL is not configured')) {
    return res.status(503).json({
      error: 'Database is not configured. Add DATABASE_URL in Vercel Project Settings -> Environment Variables.',
    })
  }
  if (err?.code === '42P01') {
    return res.status(503).json({
      error: 'Database tables are not initialized yet. Check database permissions and retry.',
    })
  }
  if (err?.code === 'ECONNREFUSED' || err?.code === 'ENOTFOUND' || err?.code === '28P01') {
    return res.status(503).json({
      error: `Database connection failed (${err.code}). Verify DATABASE_URL in environment variables.`,
    })
  }

  return res.status(500).json({ error: 'Internal server error' })
}
