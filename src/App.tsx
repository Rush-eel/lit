import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useSession } from './api/hooks'
import { Layout } from './components/Layout'
import { ErrorNote, Loading } from './components/ui'
import { Calendar } from './pages/Calendar'
import { Login } from './pages/Login'
import { Progress } from './pages/Progress'
import { Recap } from './pages/Recap'
import { Roadmap } from './pages/Roadmap'
import { Settings } from './pages/Settings'
import { Today } from './pages/Today'
import { Week } from './pages/Week'

export function App() {
  const session = useSession()
  if (session.isPending) return <Loading />
  if (session.isError)
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorNote error={session.error} retry={() => session.refetch()} />
      </div>
    )
  if (!session.data.authenticated) return <Login />
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Today />} />
          <Route path="week/:monday?" element={<Week />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="progress" element={<Progress />} />
          <Route path="recap/:monday" element={<Recap />} />
          <Route path="roadmap" element={<Roadmap />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
