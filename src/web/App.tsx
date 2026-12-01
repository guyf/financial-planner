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
  { path: '/', label: 'Dashboard', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
  { path: '/expenditure', label: 'Expenditure', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01' },
  { path: '/investments', label: 'Investments', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
  { path: '/planning', label: 'Planning', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
]

function Icon({ path, className, width = 2 }: { path: string; className: string; width?: number }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={width}>
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  )
}

function Navigation() {
  return (
    <nav className="sticky top-0 z-40 border-b border-gray-200 bg-white shadow-sm">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 sm:px-6 md:gap-x-6">
        <Link to="/" className="mr-6 flex w-full items-center gap-2.5 sm:w-auto">
          <Icon path="M12 6v12m-8-6h16M5 9l7-5 7 5M5 15l7 5 7-5" className="h-7 w-7 text-indigo-600" width={1.8} />
          <span className="text-xl font-extrabold tracking-tight text-gray-900">Financial Planner</span>
        </Link>
        {PAGES.map((page) => (
          <NavLink key={page.path} to={page.path} end
            className={({ isActive }) => `flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${isActive ? 'bg-indigo-100 text-indigo-700' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'}`}>
            <Icon path={page.icon} className="h-4 w-4" />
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
