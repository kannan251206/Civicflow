import { createContext, useContext, useEffect, useState } from 'react'
import { apiRequest, getToken, setToken } from '@/lib/api'
import { useLanguage } from '@/context/LanguageContext'

const AuthContext = createContext(null)

function normalizeUser(u) {
  if (!u) return null
  const verifications =
    Array.isArray(u.verifications) && u.verifications.length > 0
      ? u.verifications
      : [
          { label: 'Aadhaar Verified', verified: false },
          { label: 'Mobile Verified', verified: false },
          { label: 'Email Verified', verified: true },
          { label: 'Address Proof', verified: false },
        ]

  const verifiedCount = verifications.filter((v) => v.verified).length
  const profileCompletion = Math.round((verifiedCount / verifications.length) * 100)

  return {
    ...u,
    verifications,
    profileCompletion,
  }
}

export function AuthProvider({ children }) {
  const { setLang } = useLanguage()
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(() => Boolean(getToken()))

  useEffect(() => {
    const token = getToken()
    if (!token) {
      setAuthLoading(false)
      return
    }

    let cancelled = false
    apiRequest('/auth/me')
      .then((data) => {
        if (cancelled) return
        const u = normalizeUser(data.user)
        setUser(u)
        if (u?.preferredLang) {
          setLang(u.preferredLang, false)
        }
      })
      .catch(() => {
        if (cancelled) return
        setToken(null)
        setUser(null)
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const login = async (email, password) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
    setToken(data.token)
    const u = normalizeUser(data.user)
    setUser(u)
    if (u?.preferredLang) {
      setLang(u.preferredLang, false)
    }
    return u
  }

  const register = async (name, email, password) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    })
    setToken(data.token)
    const u = normalizeUser(data.user)
    setUser(u)
    return u
  }

  const logout = () => {
    setToken(null)
    setUser(null)
  }

  const updateVerification = async (label, verified, docDetails) => {
    if (!user) return
    const updatedVerifications = user.verifications.map((v) => {
      if (v.label === label) {
        return {
          ...v,
          verified,
          docName: docDetails?.docName ?? (verified ? v.docName : undefined),
          docData: docDetails?.docData ?? (verified ? v.docData : undefined),
          docSize: docDetails?.docSize ?? (verified ? v.docSize : undefined),
          uploadedAt: docDetails?.uploadedAt ?? (verified ? v.uploadedAt : undefined),
          docNumber: docDetails?.docNumber ?? (verified ? v.docNumber : undefined),
        }
      }
      return v
    })

    const nextUser = normalizeUser({
      ...user,
      verifications: updatedVerifications,
    })
    setUser(nextUser)

    const data = await apiRequest('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ verifications: updatedVerifications }),
    })
    setUser(normalizeUser(data.user))
  }

  const updateUser = async (partial) => {
    if (!user) return
    setUser((prev) => (prev ? normalizeUser({ ...prev, ...partial }) : null))
    const payload = {}
    if (partial.name !== undefined) payload.name = partial.name
    if (partial.preferredLang !== undefined) payload.preferredLang = partial.preferredLang
    if (partial.verifications !== undefined) payload.verifications = partial.verifications

    if (Object.keys(payload).length > 0) {
      const data = await apiRequest('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      setUser(normalizeUser(data.user))
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        updateVerification,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
