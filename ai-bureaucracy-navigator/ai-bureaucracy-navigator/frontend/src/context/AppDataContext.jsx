import { createContext, useContext, useEffect, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'

const AppDataContext = createContext(null)

export function AppDataProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const [applications, setApplications] = useState([])
  const [documents, setDocuments] = useState([])
  const [loadingData, setLoadingData] = useState(false)

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setApplications([])
      setDocuments([])
      return
    }

    let cancelled = false
    setLoadingData(true)

    Promise.all([
      apiRequest('/applications'),
      apiRequest('/documents'),
    ])
      .then(([appsRes, docsRes]) => {
        if (cancelled) return
        setApplications(appsRes?.applications ?? [])
        setDocuments(docsRes?.documents ?? [])
      })
      .catch((err) => {
        console.error('Failed to load user data from Neon DB:', err.message)
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false)
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user?.id])

  const startApplication = async (serviceId) => {
    const existing = applications.find((a) => a.serviceId === serviceId)
    if (existing) return existing

    const data = await apiRequest('/applications', {
      method: 'POST',
      body: JSON.stringify({ serviceId }),
    })

    const app = data.application
    setApplications((prev) => {
      if (prev.some((a) => a.id === app.id)) return prev
      return [app, ...prev]
    })
    return app
  }

  const advanceApplication = async (id, stepIndex, status) => {
    const data = await apiRequest(`/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ currentStepIndex: stepIndex, status }),
    })

    const updated = data.application
    setApplications((prev) => prev.map((a) => (a.id === id ? updated : a)))
    return updated
  }

  const deleteApplication = async (id) => {
    await apiRequest(`/applications/${id}`, { method: 'DELETE' })
    setApplications((prev) => prev.filter((a) => a.id !== id))
  }

  const scanDocument = async (file) => {
    const formData = new FormData()
    formData.append('file', file)
    const data = await apiRequest('/documents/scan', {
      method: 'POST',
      body: formData,
    })
    const doc = data.document
    setDocuments((prev) => [doc, ...prev])
    return doc
  }

  const rescanDocument = async (id) => {
    const data = await apiRequest(`/documents/${id}/rescan`, {
      method: 'POST',
    })
    const updated = data.document
    setDocuments((prev) => prev.map((d) => (d.id === id ? updated : d)))
    return updated
  }

  const removeDocument = async (id) => {
    await apiRequest(`/documents/${id}`, { method: 'DELETE' })
    setDocuments((prev) => prev.filter((d) => d.id !== id))
  }

  return (
    <AppDataContext.Provider
      value={{
        applications,
        documents,
        loadingData,
        startApplication,
        advanceApplication,
        deleteApplication,
        scanDocument,
        rescanDocument,
        removeDocument,
      }}
    >
      {children}
    </AppDataContext.Provider>
  )
}

export function useAppData() {
  const ctx = useContext(AppDataContext)
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider')
  return ctx
}
