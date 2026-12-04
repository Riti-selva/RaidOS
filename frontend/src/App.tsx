import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { LiveProvider } from './context/LiveContext'
import { ToastProvider } from './context/ToastContext'
import Dashboard from './pages/Dashboard'
import WorkflowBuilder from './pages/WorkflowBuilder'
import LiveMonitor from './pages/LiveMonitor'
import SessionCenter from './pages/SessionCenter'
import ScenarioLab from './pages/ScenarioLab'
import Autopilot from './pages/Autopilot'
import History from './pages/History'

export default function App() {
  return (
    <ToastProvider>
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
            </Route>
          </Routes>
        </BrowserRouter>
      </LiveProvider>
    </ToastProvider>
  )
}
