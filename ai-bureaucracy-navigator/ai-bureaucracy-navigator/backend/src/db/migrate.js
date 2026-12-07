import '../config/env.js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pg from 'pg'
import { isDatabaseConfigured } from './pool.js'

const { Pool } = pg
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export async function migrate() {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured')
  }

  // Per Neon best practices: use direct (unpooled) connection for schema migrations when available
  const pooledUrl = process.env.DATABASE_URL?.trim()
  const migrationUrl = pooledUrl?.includes('-pooler.')
    ? pooledUrl.replace('-pooler.', '.')
    : (process.env.DATABASE_URL_UNPOOLED || pooledUrl)?.trim()
  const useSsl = Boolean(
    migrationUrl &&
      (migrationUrl.includes('neon.tech') ||
        migrationUrl.includes('sslmode=require') ||
        process.env.DB_SSL === 'true'),
  )

  const migrationPool = new Pool({
    connectionString: migrationUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15000,
  })

  try {
    console.log('[Neon DB] Running database migrations (direct connection)...')
    const migrationsDir = path.join(__dirname, 'migrations')
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()

    for (const file of files) {
      console.log(`[Neon DB] Applying migration: ${file}`)
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
      await migrationPool.query(sql)
    }
    console.log('[Neon DB] Migrations applied successfully!')
  } finally {
    await migrationPool.end()
  }
}

if (process.argv[1]?.endsWith('migrate.js')) {
  migrate()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Neon DB] Migration failed:', err.message)
      process.exit(1)
    })
}
