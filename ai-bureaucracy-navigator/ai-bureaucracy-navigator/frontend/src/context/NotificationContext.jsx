import { createContext, useContext, useEffect, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'

const NotificationContext = createContext(null)

export function NotificationProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const [notifications, setNotifications] = useState([])

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setNotifications([])
      return
    }

    let cancelled = false
    apiRequest('/notifications')
      .then((data) => {
        if (!cancelled) setNotifications(data?.notifications ?? [])
      })
      .catch((err) => {
        console.error('Failed to load notifications from Neon DB:', err.message)
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user?.id])

  const unreadCount = notifications.filter((n) => !n.read).length

  const markAsRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' })
    } catch {
      // ignore sync error
    }
  }

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    try {
      await apiRequest('/notifications/read-all', { method: 'PATCH' })
    } catch {
      // ignore sync error
    }
  }

  const deleteNotification = async (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    try {
      await apiRequest(`/notifications/${id}`, { method: 'DELETE' })
    } catch {
      // ignore sync error
    }
  }

  const clearAll = async () => {
    setNotifications([])
    try {
      await apiRequest('/notifications', { method: 'DELETE' })
    } catch {
      // ignore sync error
    }
  }

  const addNotification = async (item) => {
    if (!isAuthenticated) return
    try {
      const data = await apiRequest('/notifications', {
        method: 'POST',
        body: JSON.stringify(item),
      })
      if (data?.notification) {
        setNotifications((prev) => [data.notification, ...prev])
      }
    } catch (err) {
      console.error('Failed to save notification:', err.message)
    }
  }

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        clearAll,
        addNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const ctx = useContext(NotificationContext)
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider')
  return ctx
}
