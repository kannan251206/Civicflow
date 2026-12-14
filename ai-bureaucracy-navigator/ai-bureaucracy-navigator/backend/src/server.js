import './config/env.js'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { checkDatabaseHealth, isDatabaseConfigured } from './db/pool.js'
import { migrate } from './db/migrate.js'
import { seed } from './db/seed.js'
import { isObjectStorageConfigured } from './storage/objectStorage.js'
import { authRouter } from './routes/auth.routes.js'
import { servicesRouter } from './routes/services.routes.js'
import { applicationsRouter } from './routes/applications.routes.js'
import { documentsRouter } from './routes/documents.routes.js'
import { notificationsRouter } from './routes/notifications.routes.js'
import { chatRouter } from './routes/chat.routes.js'
import { errorHandler } from './middleware/errorHandler.js'

const app = express()
const PORT = process.env.PORT ? Number(process.env.PORT) : 4000

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
  : process.env.VERCEL
    ? true
    : 'http://localhost:5173'

app.use(helmet())
app.use(cors({ origin: corsOrigin }))
app.use(express.json({ limit: '20mb' }))

let dbInitPromise = null
async function ensureDatabaseReady() {
  if (!isDatabaseConfigured()) return
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      await migrate()
      await seed()
    })().catch((err) => {
      dbInitPromise = null
      throw err
    })
  }
  await dbInitPromise
}

// On Vercel serverless, lazily run migrations/seed once per cold start
if (process.env.VERCEL) {
  app.use('/api', async (req, _res, next) => {
    if (req.path === '/health') return next()
    try {
      await ensureDatabaseReady()
      next()
    } catch (err) {
      next(err)
    }
  })
}

app.get('/', (_req, res) => {
  res.json({
    name: 'CivicFlow API',
    status: 'running',
    frontend: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      services: '/api/services',
      applications: '/api/applications',
      documents: '/api/documents',
      notifications: '/api/notifications',
      chat: '/api/chat',
    },
  })
})

app.get('/api/health', async (_req, res) => {
  const db = await checkDatabaseHealth()
  const storageConfigured = isObjectStorageConfigured()
  res.status(db.connected ? 200 : 503).json({
    status: db.connected ? 'ok' : 'degraded',
    database: db.connected ? 'connected' : 'disconnected',
    provider: 'neon-postgresql',
    branch: process.env.NEON_BRANCH || 'unknown',
    objectStorage: {
      configured: storageConfigured,
      bucket: process.env.NEON_STORAGE_BUCKET || 'uploads',
    },
    ...(db.error ? { error: db.error } : {}),
  })
})

app.use('/api/auth', authRouter)
app.use('/api/services', servicesRouter)
app.use('/api/applications', applicationsRouter)
app.use('/api/documents', documentsRouter)
app.use('/api/notifications', notificationsRouter)
app.use('/api/chat', chatRouter)

// Keep error handling last
app.use(errorHandler)

async function startServer() {
  const db = await checkDatabaseHealth()
  if (db.connected) {
    try {
      await migrate()
      await seed()
      console.log('[Neon DB] Connected, migrated, and seeded.')
    } catch (err) {
      console.error('[Neon DB] Initialization warning:', err.message)
    }
  } else {
    console.warn(`[Neon DB] Not connected yet (${db.error}). Check DATABASE_URL in .env.local or backend/.env.`)
  }

  app.listen(PORT, () => {
    console.log(`CivicFlow API listening on http://localhost:${PORT}`)
  })
}

if (!process.env.VERCEL) {
  startServer()
}

export default app
