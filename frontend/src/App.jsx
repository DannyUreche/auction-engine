import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './auth.jsx'
import Layout from './components/Layout.jsx'
import { Loading } from './components/ui.jsx'
import Home from './pages/Home.jsx'

// The item page is the most visited page after home, but it is not needed to show home: it gets its own chunk,
// fetched right away when the visit starts on an item and otherwise in the first idle moment after the page loaded
// (so a click on a card still opens it at once, with the photo morph of viewTransition.js)
const loadItemDetail = () => import('./pages/ItemDetail.jsx')
const ItemDetail = lazy(loadItemDetail)
if (typeof window !== 'undefined') {
  if (window.location.pathname.startsWith('/items/')) loadItemDetail()
  else window.addEventListener('load', () => (window.requestIdleCallback ?? setTimeout)(() => loadItemDetail()), { once: true })
}

// Pages most visitors don't open are loaded on demand (smaller first download)
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'))
const Login = lazy(() => import('./pages/Login.jsx'))
const Profile = lazy(() => import('./pages/Profile.jsx'))
const Register = lazy(() => import('./pages/Register.jsx'))
const ResetPassword = lazy(() => import('./pages/ResetPassword.jsx'))
const VerifyEmail = lazy(() => import('./pages/VerifyEmail.jsx'))
const Account = lazy(() => import('./pages/Account.jsx'))
const About = lazy(() => import('./pages/About.jsx'))
const Help = lazy(() => import('./pages/Help.jsx'))
const InstallApp = lazy(() => import('./pages/InstallApp.jsx'))
const Faq = lazy(() => import('./pages/Faq.jsx'))
const Search = lazy(() => import('./pages/Search.jsx'))
const ForYou = lazy(() => import('./pages/ForYou.jsx'))
const Campaigns = lazy(() => import('./pages/Campaigns.jsx'))
const CampaignPage = lazy(() => import('./pages/Campaigns.jsx').then((m) => ({ default: m.CampaignPage })))
const Admin = lazy(() => import('./pages/Admin.jsx'))
const NewItem = lazy(() => import('./pages/NewItem.jsx'))
const Privacy = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Privacy })))
const Terms = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Terms })))
const Accessibility = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Accessibility })))
const Leaderboard = lazy(() => import('./pages/Leaderboard.jsx'))
const Market = lazy(() => import('./pages/Market.jsx'))
const Collection = lazy(() => import('./pages/Collection.jsx'))
const Transparency = lazy(() => import('./pages/Transparency.jsx'))
const Status = lazy(() => import('./pages/Status.jsx'))
const Compare = lazy(() => import('./pages/Compare.jsx'))
const LiveShows = lazy(() => import('./pages/LiveShows.jsx'))
const LiveShowStage = lazy(() => import('./pages/LiveShowStage.jsx'))
const NewLiveShow = lazy(() => import('./pages/NewLiveShow.jsx'))
// Clickable demo of the planned buyer-seller chat and Vinted-style checkout (docs/IDEI.md), simulated in the browser
const ChatPayDemo = lazy(() => import('./demo/ChatPayDemo.jsx'))
const ItemPageDemo = lazy(() => import('./demo/ItemPageDemo.jsx'))
const PhoneGridDemo = lazy(() => import('./demo/PhoneGridDemo.jsx'))
// Yellow-and-black redesign directions for the owner to pick from (2026-12-20), outside the site's Layout
const DesignDemo = lazy(() => import('./demo/design/DesignDemo.jsx'))
const MyOffers = lazy(() => import('./pages/MyOffers.jsx'))

// Paginile pentru vanzare si cont cer autentificare; licitatiile se pot vedea si fara cont
// adminOnly: pagina e doar pentru administratori (ceilalti sunt trimisi pe pagina principala)
function RequireAuth({ children, adminOnly = false }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (adminOnly && !user.admin) return <Navigate to="/" replace />
  return children
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/demo/design" element={<DesignDemo />} />
        <Route element={<Layout />}>
          {/* Publice */}
          <Route path="/" element={<Home />} />
          <Route path="/items/:id" element={<ItemDetail />} />
          <Route path="/users/:username" element={<Profile />} />
          <Route path="/despre" element={<About />} />
          <Route path="/ajutor" element={<Help />} />
          <Route path="/confidentialitate" element={<Privacy />} />
          <Route path="/termeni" element={<Terms />} />
          <Route path="/accesibilitate" element={<Accessibility />} />
          <Route path="/intrebari" element={<Faq />} />
          <Route path="/cauta" element={<Search />} />
          <Route path="/transparenta" element={<Transparency />} />
          <Route path="/status" element={<Status />} />
          <Route path="/aplicatie" element={<InstallApp />} />
          <Route path="/campanii" element={<Campaigns />} />
          <Route path="/pentru-tine" element={<RequireAuth><ForYou /></RequireAuth>} />
          <Route path="/campanii/:slug" element={<CampaignPage />} />
          <Route path="/clasament" element={<Leaderboard />} />
          <Route path="/demo/chat-plata" element={<ChatPayDemo />} />
          <Route path="/demo/pagina-obiect" element={<ItemPageDemo />} />
          <Route path="/demo/grila-telefon" element={<PhoneGridDemo />} />
          <Route path="/ofertele-mele" element={<RequireAuth><MyOffers /></RequireAuth>} />
          {/* market statistics: only for admins (owner, 2026-12-12) */}
          <Route path="/piata" element={<RequireAuth adminOnly><Market /></RequireAuth>} />
          <Route path="/colectii/:id" element={<Collection />} />
          <Route path="/compara" element={<Compare />} />
          <Route path="/live" element={<LiveShows />} />
          <Route path="/live/:id" element={<LiveShowStage />} />
          <Route
            path="/live/nou"
            element={
              <RequireAuth>
                <NewLiveShow />
              </RequireAuth>
            }
          />
          {/* Doar pentru utilizatori logati */}
          <Route
            path="/sell"
            element={
              <RequireAuth>
                <NewItem />
              </RequireAuth>
            }
          />
          <Route
            path="/account"
            element={
              <RequireAuth>
                <Account />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAuth adminOnly>
                <Admin />
              </RequireAuth>
            }
          />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
