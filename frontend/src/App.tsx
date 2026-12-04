import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import CrashGuard from './components/CrashGuard'
import { LiveProvider } from './context/LiveContext'
import { ToastProvider } from './context/ToastContext'
import { PrefsProvider } from './context/PrefsContext'
import Dashboard from './pages/Dashboard'
import WorkflowBuilder from './pages/WorkflowBuilder'
import LiveMonitor from './pages/LiveMonitor'
import SessionCenter from './pages/SessionCenter'
import ScenarioLab from './pages/ScenarioLab'
import Autopilot from './pages/Autopilot'
import History from './pages/History'
import Shield from './pages/Shield'
import Settings from './pages/Settings'
import Companion from './pages/Companion'

export default function App() {
  return (
    <CrashGuard>
    <ToastProvider>
      <PrefsProvider>
      <LiveProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="builder" element={<WorkflowBuilder />} />
              <Route path="monitor" element={<LiveMonitor />} />
              <Route path="sessions" element={<SessionCenter />} />
              <Route path="scenarios" element={<ScenarioLab />} />
              <Route path="chaos" element={<ScenarioLab />} />
              <Route path="autopilot" element={<Autopilot />} />
              <Route path="history" element={<History />} />
              <Route path="shield" element={<Shield />} />
              <Route path="settings" element={<Settings />} />
              <Route path="companion" element={<Companion />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </LiveProvider>
      </PrefsProvider>
    </ToastProvider>
    </CrashGuard>
  )
}
