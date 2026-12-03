import { useEffect, useState } from 'react'
import './App.css'
import GlobalSearch from './components/GlobalSearch.jsx'
import StockWatchlist from './pages/StockWatchlist.jsx'
import StockUniverse from './pages/StockUniverse.jsx'
import StockAnalysis from './pages/StockAnalysis.jsx'
import PaperTrading from './pages/PaperTrading.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import { watchlistService } from './services/watchlistService.js'
import { stockAnalysisProfileService } from './services/stockAnalysisProfileService.js'
import { useAuth } from './auth/AuthContext.jsx'
import { authService } from './services/authService.js'
import { t } from './i18n.js'
import Overview from './pages/Overview.jsx'
import { setOverviewResearchOwner } from './pages/overviewResearchStore.js'

const STOCK_UNIVERSE_ENABLED = import.meta.env.VITE_STOCK_UNIVERSE_ENABLED === 'true'

const navigation = [
  { label: 'Overview', icon: 'overview' },
  { label: 'Portfolio', icon: 'portfolio' },
  { label: 'Watchlist', icon: 'watchlist' },
  { label: 'Stock Analysis', icon: 'analysis' },
  { label: 'Stock Universe', icon: 'screener' },
  { label: 'Paper Trading', icon: 'trading' },
  { label: 'Risk Lab', icon: 'risk' },
  { label: 'News', icon: 'news' },
]
const VALID_PAGES = new Set([...navigation.map((item) => item.label), 'Settings', 'Overview'])

function readRoute() {
  const params = new URLSearchParams(window.location.search)
  const requestedPage = params.get('page')
  const requestedSymbol = (params.get('symbol') || 'NVDA').toUpperCase()
  return {
    page: VALID_PAGES.has(requestedPage) ? requestedPage : 'Overview',
    symbol: /^[A-Z][A-Z0-9.-]{0,9}$/.test(requestedSymbol) ? requestedSymbol : 'NVDA',
    settingsSection: params.get('section') || 'Stock Analysis Profiles',
  }
}

function Icon({ name, size = 18 }) {
  const paths = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></>,
    portfolio: <><path d="M3 8h18v12H3z" /><path d="M8 8V5h8v3M3 12h18M10 12v2h4v-2" /></>,
    watchlist: <><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" /></>,
    analysis: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-5 3 2 5-7" /></>,
    screener: <><path d="M4 6h16M7 12h10M10 18h4" /><circle cx="8" cy="6" r="1" /><circle cx="15" cy="12" r="1" /></>,
    trading: <><path d="M7 7h13l-3-3M17 17H4l3 3" /><path d="M20 7a8 8 0 0 1-2 12M4 17A8 8 0 0 1 6 5" /></>,
    risk: <><path d="M12 3 21 8v5c0 4.5-3.1 7.3-9 9-5.9-1.7-9-4.5-9-9V8l9-5Z" /><path d="m9 12 2 2 4-4" /></>,
    news: <><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4L7.5 15a8 8 0 0 1 0-1.9L6.1 12l1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 1.9Z" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
    chevron: <path d="m7 10 5 5 5-5" />,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    dots: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  }

  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  )
}

function App() {
  const { authUser, profile, preferences, isAdmin } = useAuth()
  const [route, setRoute] = useState(readRoute)
  const activePage = route.page
  const selectedSymbol = route.symbol
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [watchlist, setWatchlist] = useState(() => watchlistService.getWatchlist())
  const [profiles, setProfiles] = useState(() => stockAnalysisProfileService.getProfiles())
  const [activeProfile, setActiveProfile] = useState(() => stockAnalysisProfileService.getActiveProfile())
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [searchFocusRequest, setSearchFocusRequest] = useState(0)
  const firstName = profile?.first_name || profile?.firstName || authUser?.user_metadata?.first_name || 'Investor'
  const lastName = profile?.last_name || profile?.lastName || authUser?.user_metadata?.last_name || ''
  const displayName = profile?.display_name || profile?.displayName || authUser?.user_metadata?.display_name || [firstName, lastName].filter(Boolean).join(' ')
  const initials = `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || 'MP'
  useEffect(() => watchlistService.subscribe(setWatchlist), [])
  useEffect(() => stockAnalysisProfileService.subscribe((state) => {
    setProfiles(state.profiles)
    setActiveProfile(state.profiles.find((profile) => profile.id === state.activeProfileId)
      ?? state.profiles.find((profile) => profile.id === state.defaultProfileId)
      ?? state.profiles.find((profile) => profile.id === 'standard'))
  }), [])

  useEffect(() => {
    setOverviewResearchOwner(authUser?.id ?? null)
  }, [authUser?.id])

  useEffect(() => {
    const handlePopState = () => setRoute(readRoute())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  function writeRoute(page, symbol, replace = false) {
    const url = new URL(window.location.href)
    url.searchParams.set('page', page)
    if (symbol) url.searchParams.set('symbol', symbol)
    else url.searchParams.delete('symbol')
    window.history[replace ? 'replaceState' : 'pushState']({}, '', url)
    setRoute({ page, symbol: symbol || 'NVDA' })
  }

  function navigate(label) {
    if (!confirmSettingsNavigation()) return
    writeRoute(label, selectedSymbol)
    setMobileNavOpen(false)
  }

  function confirmSettingsNavigation() {
    return window.dispatchEvent(new Event('marketpilot:before-navigate', { cancelable: true }))
  }

  function openProfileManager() {
    if (!confirmSettingsNavigation()) return
    const url = new URL(window.location.href)
    url.searchParams.set('page', 'Settings')
    url.searchParams.set('section', 'Stock Analysis Profiles')
    if (selectedSymbol) url.searchParams.set('symbol', selectedSymbol)
    window.history.pushState({}, '', url)
    setRoute({ page: 'Settings', symbol: selectedSymbol, settingsSection: 'Stock Analysis Profiles' })
  }

  function openStock(symbol) {
    if (!confirmSettingsNavigation()) return
    writeRoute('Stock Analysis', symbol)
    setMobileNavOpen(false)
  }

  function openPaperTrading(symbol = selectedSymbol) {
    if (!confirmSettingsNavigation()) return
    writeRoute('Paper Trading', symbol)
    setMobileNavOpen(false)
  }

  function openOverviewSettings() {
    if (!confirmSettingsNavigation()) return
    const url = new URL(window.location.href)
    url.searchParams.set('page', 'Settings')
    url.searchParams.set('section', 'Overview')
    window.history.pushState({}, '', url)
    setRoute({ page: 'Settings', symbol: selectedSymbol, settingsSection: 'Overview' })
  }

  function toggleWatchlist(stock) {
    watchlistService.toggleWatchlist(stock)
    setWatchlist(watchlistService.getWatchlist())
  }

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar${mobileNavOpen ? ' sidebar-open' : ''}${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); navigate('Overview') }}>
          <span className="brand-mark"><span /><span /><span /></span>
          <span className="brand-name">market<span>pilot</span></span>
          <button className="mobile-close" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}><Icon name="close" /></button>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <button key={item.label} className={`nav-item${activePage === item.label ? ' active' : ''}`} onClick={() => navigate(item.label)}>
              <Icon name={item.icon} />
              <span>{t(item.label)}</span>
              {item.label === 'Watchlist' && watchlist.length > 0 && <span className="nav-count">{watchlist.length}</span>}
              {item.label === 'Paper Trading' && <span className="nav-badge">BETA</span>}
              {item.label === 'Stock Universe' && !STOCK_UNIVERSE_ENABLED && <span className="nav-badge" aria-label="Coming soon">SOON</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="upgrade-card">
            <div className="upgrade-icon"><Icon name="analysis" size={17} /></div>
            <strong>Invest with clarity</strong>
            <p>Your next great idea starts with the right insight.</p>
            <button onClick={() => navigate('Stock Analysis')}>Explore analysis <span>→</span></button>
          </div>
          <button className={`nav-item settings-link${activePage === 'Settings' ? ' active' : ''}`} onClick={() => navigate('Settings')}>
            <Icon name="settings" /><span>Settings</span>
          </button>
          <button className="profile-button" onClick={() => navigate('Settings')}>
            <span className="avatar">{initials}</span>
            <span className="profile-copy"><strong>{displayName}</strong><small>{isAdmin ? 'Administrator' : 'MarketPilot account'}</small></span>
            <Icon name="dots" size={19} />
          </button>
        </div>
      </aside>

      <main className={`main-panel${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
        <header className="topbar">
          <button className="mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Icon name="menu" /></button>
          <button className="desktop-collapse" type="button" aria-label={sidebarCollapsed ? 'Expand side navigation' : 'Collapse side navigation'} aria-pressed={sidebarCollapsed} onClick={() => setSidebarCollapsed((current) => !current)}><Icon name="menu" size={17} /></button>
          <div className="breadcrumb">Workspace <span>/</span> <strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <GlobalSearch
              onSelect={openStock}
              watchlist={watchlist}
              onToggleWatchlist={toggleWatchlist}
              focusRequest={searchFocusRequest}
            />
            <span className="shell-data-status"><i /> Data sources by section</span>
            <div className="shell-menu-anchor">
              <button className="icon-button notification-button" aria-label="Notifications" aria-haspopup="true" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((current) => !current)}><Icon name="bell" size={18} /></button>
              {notificationsOpen && <div className="shell-popover" role="status"><strong>Notifications</strong><span>You&apos;re all caught up.</span></div>}
            </div>
            <div className="shell-menu-anchor">
              <button className="topbar-profile" type="button" onClick={() => setProfileMenuOpen((current) => !current)} aria-label="Open profile and settings" aria-haspopup="true" aria-expanded={profileMenuOpen}><span className="topbar-avatar">{initials}</span><span>{displayName}</span><Icon name="chevron" size={13} /></button>
              {profileMenuOpen && <div className="shell-popover profile-popover"><strong>{displayName}</strong><button type="button" onClick={() => { setProfileMenuOpen(false); window.history.pushState({}, '', '?page=Settings&section=My Profile'); setRoute({ page: 'Settings', symbol: selectedSymbol, settingsSection: 'My Profile' }) }}>My Profile</button><button type="button" onClick={() => { setProfileMenuOpen(false); window.history.pushState({}, '', '?page=Settings&section=Appearance'); setRoute({ page: 'Settings', symbol: selectedSymbol, settingsSection: 'Appearance' }) }}>Preferences</button><button type="button" onClick={() => { setProfileMenuOpen(false); window.history.pushState({}, '', '?page=Settings&section=Security'); setRoute({ page: 'Settings', symbol: selectedSymbol, settingsSection: 'Security' }) }}>Security</button>{isAdmin && <button type="button" onClick={() => { setProfileMenuOpen(false); window.history.pushState({}, '', '?page=Settings&section=Administration'); setRoute({ page: 'Settings', symbol: selectedSymbol, settingsSection: 'Administration' }) }}>Administration</button>}<button type="button" onClick={() => authService.signOut()}>Sign Out</button></div>}
            </div>
          </div>
        </header>

        {STOCK_UNIVERSE_ENABLED && <StockUniverse
          visible={activePage === 'Stock Universe'}
          onSelectStock={openStock}
          watchlist={watchlist}
          onToggleWatchlist={toggleWatchlist}
        />}
        {activePage === 'Overview' ? (
          <Overview
            profile={profile}
            authUser={authUser}
            preferences={preferences}
            watchlist={watchlist}
            onOpenStock={openStock}
            onOpenPaperTrading={openPaperTrading}
            onOpenWatchlist={() => navigate('Watchlist')}
            onOpenNews={() => navigate('News')}
            onOpenSettings={openOverviewSettings}
            onSearchStocks={() => setSearchFocusRequest((count) => count + 1)}
          />
        ) : activePage === 'Stock Analysis' ? (
          <StockAnalysis
            key={selectedSymbol}
            initialSymbol={selectedSymbol}
            onSelectSymbol={openStock}
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
            activeViewProfile={activeProfile}
            profiles={profiles}
            onSelectProfile={(profileId) => stockAnalysisProfileService.setActiveProfile(profileId)}
            onManageProfiles={openProfileManager}
            onPaperTrade={openPaperTrading}
          />
        ) : activePage === 'Watchlist' ? (
          <StockWatchlist
            watchlist={watchlist}
            onSelectStock={openStock}
            onRemoveStock={(symbol) => watchlistService.removeFromWatchlist(symbol)}
            onBrowseUniverse={() => navigate('Stock Universe')}
            onSearchStocks={() => setSearchFocusRequest((count) => count + 1)}
          />
        ) : activePage === 'Settings' ? (
          <SettingsPage initialSection={route.settingsSection} onOpenStockAnalysis={() => navigate('Stock Analysis')} />
        ) : activePage === 'Paper Trading' ? (
          <PaperTrading initialSymbol={selectedSymbol} onSelectSymbol={openStock} />
        ) : activePage === 'Stock Universe' && !STOCK_UNIVERSE_ENABLED ? (
          <section className="coming-soon" aria-labelledby="stock-universe-coming-soon">
            <div className="coming-icon"><Icon name="screener" size={25} /></div>
            <p className="eyebrow">CLOSED BETA</p>
            <h1 id="stock-universe-coming-soon">Stock Universe is coming soon</h1>
            <p className="heading-subtitle">Stock screening is temporarily unavailable while we complete data-quality and efficiency improvements.</p>
            <button className="primary-button" onClick={() => navigate('Overview')}>Back to overview <span>→</span></button>
          </section>
        ) : activePage === 'Stock Universe' ? null : (
          <section className="coming-soon">
            <div className="coming-icon"><Icon name={navigation.find((item) => item.label === activePage)?.icon || 'settings'} size={25} /></div>
            <p className="eyebrow">MARKETPILOT WORKSPACE</p>
            <h1>{activePage}</h1>
            <p className="heading-subtitle">This workspace is ready for your next move. We&apos;re putting the finishing touches on this view.</p>
            <button className="primary-button" onClick={() => navigate('Overview')}>Back to overview <span>→</span></button>
          </section>
        )}
      </main>
    </div>
  )
}

export default App
