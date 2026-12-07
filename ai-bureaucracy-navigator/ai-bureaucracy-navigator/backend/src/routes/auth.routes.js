import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errorHandler.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

export const authRouter = Router()

const DEFAULT_VERIFICATIONS = [
  { label: 'Aadhaar Verified', verified: false },
  { label: 'Mobile Verified', verified: false },
  { label: 'Email Verified', verified: true },
  { label: 'Address Proof', verified: false },
]

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
})

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
})

const updateMeSchema = z.object({
  name: z.string().trim().min(1).optional(),
  preferredLang: z.enum(['en', 'ta', 'hi']).optional(),
  verifications: z
    .array(
      z.object({
        label: z.string(),
        verified: z.boolean(),
        docName: z.string().optional(),
        docData: z.string().optional(),
        docSize: z.string().optional(),
        uploadedAt: z.string().optional(),
        docNumber: z.string().optional(),
      }),
    )
    .optional(),
})

function signToken(userId) {
  return jwt.sign({ sub: userId }, process.env.JWT_SECRET ?? 'dev-secret-change-me', {
    expiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  })
}

function formatUser(row) {
  const verifications = Array.isArray(row.verifications)
    ? row.verifications
    : typeof row.verifications === 'string'
      ? JSON.parse(row.verifications)
      : DEFAULT_VERIFICATIONS

  const verifiedCount = verifications.filter((v) => v.verified).length
  const profileCompletion =
    verifications.length > 0 ? Math.round((verifiedCount / verifications.length) * 100) : (row.profile_completion ?? 0)

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    preferredLang: row.preferred_lang ?? 'en',
    verifications,
    profileCompletion,
  }
}

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body)
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid registration payload')
    }

    const name = parsed.data.name
    const email = parsed.data.email.toLowerCase()
    const password = parsed.data.password

    const existing = await query('SELECT id FROM users WHERE email = $1', [email])
    if (existing.length > 0) {
      throw new ApiError(409, 'An account with this email already exists')
    }

    const passwordHash = await bcrypt.hash(password, 10)
    const [user] = await query(
      `INSERT INTO users (name, email, password_hash, preferred_lang, verifications, profile_completion)
       VALUES ($1, $2, $3, 'en', $4::jsonb, 25)
       RETURNING id, name, email, preferred_lang, verifications, profile_completion`,
      [name, email, passwordHash, JSON.stringify(DEFAULT_VERIFICATIONS)],
    )

    // Seed welcome notification for new user
    await query(
      `INSERT INTO notifications (user_id, title, message, category, priority, link, action_label)
       VALUES ($1, $2, $3, 'scheme', 'medium', '/app/schemes', 'Explore Schemes')`,
      [
        user.id,
        'Welcome to CivicFlow!',
        'Your account is connected to Neon PostgreSQL. Browse services to start your first guided roadmap.',
      ],
    )

    return res.status(201).json({
      token: signToken(user.id),
      user: formatUser(user),
    })
  }),
)

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid login payload')
    }

    const email = parsed.data.email.toLowerCase()
    const password = parsed.data.password

    const [user] = await query(
      `SELECT id, name, email, password_hash, preferred_lang, verifications, profile_completion
       FROM users WHERE email = $1`,
      [email],
    )
    if (!user) throw new ApiError(401, 'Invalid email or password')

    const valid = await bcrypt.compare(password, user.password_hash)
    if (!valid) throw new ApiError(401, 'Invalid email or password')

    return res.json({
      token: signToken(user.id),
      user: formatUser(user),
    })
  }),
)

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [user] = await query(
      `SELECT id, name, email, preferred_lang, verifications, profile_completion
       FROM users WHERE id = $1`,
      [req.userId],
    )
    if (!user) throw new ApiError(404, 'User not found')

    return res.json({ user: formatUser(user) })
  }),
)

authRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = updateMeSchema.safeParse(req.body)
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid profile update payload')
    }

    const { name, preferredLang, verifications } = parsed.data

    let profileCompletion = null
    if (verifications) {
      const verifiedCount = verifications.filter((v) => v.verified).length
      profileCompletion = verifications.length > 0 ? Math.round((verifiedCount / verifications.length) * 100) : 0
    }

    const [updated] = await query(
      `UPDATE users
       SET name = COALESCE($1, name),
           preferred_lang = COALESCE($2, preferred_lang),
           verifications = COALESCE($3::jsonb, verifications),
           profile_completion = COALESCE($4, profile_completion)
       WHERE id = $5
       RETURNING id, name, email, preferred_lang, verifications, profile_completion`,
      [
        name ?? null,
        preferredLang ?? null,
        verifications ? JSON.stringify(verifications) : null,
        profileCompletion,
        req.userId,
      ],
    )

    if (!updated) throw new ApiError(404, 'User not found')
    return res.json({ user: formatUser(updated) })
  }),
)
