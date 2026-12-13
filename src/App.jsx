import { BrowserRouter, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import AuthProvider from './components/AuthProvider.jsx'
import RequireAuth from './components/RequireAuth.jsx'
import Driver from './pages/Driver.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Rider from './pages/Rider.jsx'
import TrackRide from './pages/TrackRide.jsx'
import { useAuth } from './lib/auth.js'
import { maskPhone } from './lib/phone.js'

const navLinkClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-slate-900 text-white'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`

function Navbar() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/80 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <NavLink
          to="/"
          className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-yellow-400 text-base font-black text-slate-900">
            B
          </span>
          Blitzee
        </NavLink>
        <div className="flex items-center gap-1">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/rider" className={navLinkClass}>
            Rider
          </NavLink>
          <NavLink to="/driver" className={navLinkClass}>
            Driver
          </NavLink>

          {user ? (
            <div className="ml-1 flex items-center gap-2 border-l border-slate-200 pl-2">
              <span className="hidden text-xs font-semibold text-slate-600 sm:inline">
                {maskPhone(user.phone) || 'Signed in'}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <NavLink
              to="/login"
              className="ml-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
            >
              Sign in
            </NavLink>
          )}
        </div>
      </nav>
    </header>
  )
}

function DevSessionNotice() {
  const { user } = useAuth()
  if (!user?.isDev) return null

  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
      Local OTP mode: this session is not a real Supabase login, so the database
      rejects ride writes. Configure an SMS provider in Supabase and sign in with
      a texted code to use the backend.
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
          <Navbar />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
            <DevSessionNotice />
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route
                path="/rider"
                element={
                  <RequireAuth>
                    <Rider />
                  </RequireAuth>
                }
              />
              <Route
                path="/driver"
                element={
                  <RequireAuth>
                    <Driver />
                  </RequireAuth>
                }
              />
              <Route
                path="/track/:rideId"
                element={
                  <RequireAuth>
                    <TrackRide />
                  </RequireAuth>
                }
              />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
