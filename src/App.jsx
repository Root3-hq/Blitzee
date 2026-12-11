import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import Driver from './pages/Driver.jsx'
import Home from './pages/Home.jsx'
import Rider from './pages/Rider.jsx'
import TrackRide from './pages/TrackRide.jsx'

const navLinkClass = ({ isActive }) =>
  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-slate-900 text-white'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`

function Navbar() {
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
        </div>
      </nav>
    </header>
  )
}

function App() {
  return (
    <BrowserRouter>
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <Navbar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/rider" element={<Rider />} />
            <Route path="/driver" element={<Driver />} />
            <Route path="/track/:rideId" element={<TrackRide />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

export default App
