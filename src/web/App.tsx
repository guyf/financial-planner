import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import { Message } from './components/ui.tsx'

// Each page is loaded when first visited, which keeps the first load small.
const CallbackPage = lazy(() => import('./pages/CallbackPage.tsx'))
const DashboardPage = lazy(() => import('./pages/DashboardPage.tsx'))
const ExpenditurePage = lazy(() => import('./pages/ExpenditurePage.tsx'))
const InvestmentsPage = lazy(() => import('./pages/InvestmentsPage.tsx'))
const PlanningPage = lazy(() => import('./pages/PlanningPage.tsx'))

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })

const PAGES = [
  { path: '/', label: 'Dashboard' },
  { path: '/expenditure', label: 'Expenditure' },
  { path: '/investments', label: 'Investments' },
  { path: '/planning', label: 'Planning' },
]

function Navigation() {
  return (
    <nav className="sticky top-0 z-40 border-b border-gray-200 bg-white shadow-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 sm:px-6">
        <Link to="/" className="mr-4 w-full text-lg font-extrabold tracking-tight text-gray-900 sm:w-auto">Financial Planner</Link>
        {PAGES.map((page) => (
          <NavLink key={page.path} to={page.path} end
            className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-indigo-100 text-indigo-700' : 'text-gray-500 hover:bg-gray-100'}`}>
            {page.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div className="min-h-screen bg-gray-50">
          <Navigation />
          <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
            <Suspense fallback={<Message>Loading…</Message>}>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/expenditure" element={<ExpenditurePage />} />
                <Route path="/investments" element={<InvestmentsPage />} />
                <Route path="/planning" element={<PlanningPage />} />
                <Route path="/callback" element={<CallbackPage />} />
                <Route path="*" element={<Message>That page does not exist.</Message>} />
              </Routes>
            </Suspense>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
