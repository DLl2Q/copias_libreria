'use client'

import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AUTH_STORAGE_KEY, getLoginPasswordHash, isPasswordConfigured, sha256Hex } from '@/lib/auth'

export default function AuthGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (!isPasswordConfigured()) {
      setAuthenticated(true)
      setReady(true)
      return
    }

    const stored = sessionStorage.getItem(AUTH_STORAGE_KEY)
    if (stored === getLoginPasswordHash()) {
      setAuthenticated(true)
    }
    setReady(true)
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setChecking(true)
    const hash = await sha256Hex(password.trim())
    setChecking(false)

    if (hash === getLoginPasswordHash()) {
      sessionStorage.setItem(AUTH_STORAGE_KEY, hash)
      setAuthenticated(true)
    } else {
      setError('Contraseña incorrecta')
      setPassword('')
    }
  }

  const handleLogout = () => {
    sessionStorage.removeItem(AUTH_STORAGE_KEY)
    setAuthenticated(false)
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-gray-600">Cargando...</p>
      </div>
    )
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <form onSubmit={handleSubmit} className="bg-white shadow-lg rounded-lg p-8 w-full max-w-sm">
          <h1 className="text-2xl font-bold mb-6 text-center text-blue-600">Acceso al Sistema</h1>
          <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
            Contraseña
          </label>
          <input
            id="password"
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full border border-gray-300 rounded px-3 py-2 mb-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
            required
          />
          {error && <p className="text-red-600 text-sm mb-4">{error}</p>}
          <button
            type="submit"
            disabled={checking}
            className="w-full bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white py-2 rounded font-semibold transition"
          >
            {checking ? 'Verificando...' : 'Ingresar'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="relative">
      <button
        onClick={handleLogout}
        className="fixed top-2 right-2 z-50 bg-gray-700 hover:bg-gray-800 text-white text-xs px-3 py-1 rounded shadow"
      >
        Cerrar sesión
      </button>
      {children}
    </div>
  )
}
