import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useSession } from './api/hooks'
import { Layout } from './components/Layout'
import { ErrorNote, Loading } from './components/ui'
import { Calendar } from './pages/Calendar'
import { Home } from './pages/Home'
import { Journal } from './pages/Journal'
import { JournalProblem } from './pages/JournalProblem'
import { Login } from './pages/Login'
import { Play } from './pages/Play'
import { Progress } from './pages/Progress'
import { Recap } from './pages/Recap'
import { Roadmap } from './pages/Roadmap'
import { Settings } from './pages/Settings'
import { Today } from './pages/Today'
import { Week } from './pages/Week'
import { SatMath } from './sat/SatMath'
import { SatMistakes } from './sat/SatMistakes'
import { SatPlan } from './sat/SatPlan'
import { SatTests } from './sat/SatTests'
import { SatToday } from './sat/SatToday'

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
          <Route index element={<Home />} />
          <Route path="today" element={<Today />} />
          <Route path="play" element={<Play />} />
          <Route path="week/:monday?" element={<Week />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="progress" element={<Progress />} />
          <Route path="journal" element={<Journal />} />
          <Route path="journal/:slug" element={<JournalProblem />} />
          <Route path="recap/:monday" element={<Recap />} />
          <Route path="roadmap" element={<Roadmap />} />
          <Route path="sat" element={<SatToday />} />
          <Route path="sat/plan" element={<SatPlan />} />
          <Route path="sat/math" element={<SatMath />} />
          <Route path="sat/tests" element={<SatTests />} />
          <Route path="sat/mistakes" element={<SatMistakes />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
