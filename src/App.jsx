import { useState } from 'react'
import './App.css'
import StockAnalysis from './pages/StockAnalysis.jsx'

const navigation = [
  { label: 'Overview', icon: 'overview' },
  { label: 'Portfolio', icon: 'portfolio' },
  { label: 'Watchlist', icon: 'watchlist' },
  { label: 'Stock Analysis', icon: 'analysis' },
  { label: 'Screener', icon: 'screener' },
  { label: 'Paper Trading', icon: 'trading' },
  { label: 'Risk Lab', icon: 'risk' },
  { label: 'News', icon: 'news' },
]

const indices = [
  { name: 'S&P 500', value: '5,842.47', change: '+0.82%', trend: 'up', points: '0,25 9,22 18,24 27,16 36,19 45,10 54,13 63,6 72,9 82,2' },
  { name: 'NASDAQ', value: '18,256.32', change: '+1.24%', trend: 'up', points: '0,24 9,21 18,23 27,14 36,17 45,12 54,14 63,4 72,8 82,1' },
  { name: 'DOW JONES', value: '42,322.09', change: '+0.36%', trend: 'up', points: '0,22 9,23 18,17 27,20 36,13 45,15 54,9 63,13 72,5 82,4' },
  { name: 'RUSSELL 2000', value: '2,091.48', change: '−0.18%', trend: 'down', points: '0,4 9,8 18,5 27,14 36,12 45,18 54,15 63,23 72,20 82,27' },
]

const stocks = [
  { symbol: 'NVDA', name: 'NVIDIA Corporation', price: '$142.87', change: '+3.42%', trend: 'up', color: 'violet', initials: 'N' },
  { symbol: 'AAPL', name: 'Apple Inc.', price: '$232.18', change: '+1.16%', trend: 'up', color: 'slate', initials: 'A' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', price: '$338.74', change: '−2.08%', trend: 'down', color: 'red', initials: 'T' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', price: '$428.76', change: '+0.84%', trend: 'up', color: 'blue', initials: 'M' },
]

const movers = [
  { symbol: 'APP', name: 'AppLovin Corp.', change: '+8.24%', price: '$312.40', trend: 'up' },
  { symbol: 'SMCI', name: 'Super Micro Computer', change: '+6.81%', price: '$48.62', trend: 'up' },
  { symbol: 'ENPH', name: 'Enphase Energy', change: '−5.37%', price: '$58.91', trend: 'down' },
]

const topLosers = [
  { symbol: 'ENPH', name: 'Enphase Energy', change: '−5.37%', price: '$58.91', trend: 'down' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', change: '−2.08%', price: '$338.74', trend: 'down' },
  { symbol: 'INTC', name: 'Intel Corporation', change: '−1.64%', price: '$22.14', trend: 'down' },
]

const news = [
  { source: 'BLOOMBERG', time: '12 min ago', title: 'Markets rally as tech earnings beat expectations for a third straight quarter', category: 'Markets' },
  { source: 'REUTERS', time: '38 min ago', title: 'Fed officials signal patience as inflation data shows signs of cooling', category: 'Economy' },
  { source: 'CNBC', time: '1 hr ago', title: 'Nvidia expands AI chip supply agreement with major cloud providers', category: 'Technology' },
]

const chartPoints = '0,132 24,119 48,124 72,101 96,109 120,86 144,94 168,75 192,88 216,63 240,72 264,49 288,58 312,45 336,54 360,29 384,38 408,19 432,31 456,12 480,18 504,4'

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
  const [activePage, setActivePage] = useState('Overview')
  const [range, setRange] = useState('1M')
  const [moverFilter, setMoverFilter] = useState('gainers')
  const [query, setQuery] = useState('')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [watchlist, setWatchlist] = useState([])

  const visibleMovers = moverFilter === 'gainers' ? movers : topLosers
  const filteredStocks = stocks.filter((stock) =>
    `${stock.symbol} ${stock.name}`.toLowerCase().includes(query.toLowerCase()),
  )

  function navigate(label) {
    setActivePage(label)
    setMobileNavOpen(false)
  }

  function toggleWatchlist(symbol) {
    setWatchlist((current) => current.includes(symbol)
      ? current.filter((entry) => entry !== symbol)
      : [...current, symbol])
  }

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar${mobileNavOpen ? ' sidebar-open' : ''}`}>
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
              <span>{item.label}</span>
              {item.label === 'Paper Trading' && <span className="nav-badge">BETA</span>}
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
            <span className="avatar">JD</span>
            <span className="profile-copy"><strong>Jordan Davis</strong><small>Free plan</small></span>
            <Icon name="dots" size={19} />
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Icon name="menu" /></button>
          <div className="breadcrumb">Workspace <span>/</span> <strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <label className="search-box">
              <Icon name="search" size={17} />
              <input aria-label="Search stocks" placeholder="Search stocks..." value={query} onChange={(event) => setQuery(event.target.value)} />
              <kbd>⌘ K</kbd>
            </label>
            <button className="icon-button notification-button" aria-label="Notifications"><Icon name="bell" size={18} /><span /></button>
            <span className="topbar-avatar">JD</span>
          </div>
        </header>

        {activePage === 'Overview' ? (
          <div className="dashboard">
            <section className="page-heading">
              <div><p className="eyebrow">MONDAY, MAY 19, 2025 <span className="market-open"><i /> MARKET OPEN</span></p><h1>Good morning, Jordan <span>✦</span></h1><p className="heading-subtitle">Here&apos;s what&apos;s happening with your investments today.</p></div>
              <button className="primary-button" onClick={() => navigate('Paper Trading')}><Icon name="plus" size={17} /> New trade</button>
            </section>

            <section className="indices-grid" aria-label="Major market indices">
              {indices.map((index) => (
                <article className="index-card" key={index.name}>
                  <div className="index-top"><span>{index.name}</span><span className="live-dot" /></div>
                  <div className="index-value">{index.value}</div>
                  <div className="index-bottom"><span className={`change ${index.trend}`}>{index.change}</span><span className="today-label">today</span>
                    <svg className={`mini-chart ${index.trend}`} viewBox="0 0 84 30" preserveAspectRatio="none" aria-hidden="true"><polyline points={index.points} /></svg>
                  </div>
                </article>
              ))}
            </section>

            <section className="overview-grid">
              <article className="card portfolio-card">
                <div className="card-heading"><div><p className="card-kicker">TOTAL PORTFOLIO VALUE</p><div className="portfolio-value">$124,592<span>.80</span></div></div><button className="subtle-icon-button" aria-label="Portfolio options"><Icon name="dots" size={19} /></button></div>
                <div className="portfolio-change"><span className="change up">↗ $2,845.32 (2.34%)</span><span>Past month</span></div>
                <div className="chart-wrap">
                  <div className="chart-y-labels"><span>$126k</span><span>$122k</span><span>$118k</span><span>$114k</span></div>
                  <svg className="portfolio-chart" viewBox="0 0 504 152" preserveAspectRatio="none" role="img" aria-label="Portfolio value chart trending upward over the past month">
                    <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#2477e8" stopOpacity=".17" /><stop offset="100%" stopColor="#2477e8" stopOpacity="0" /></linearGradient></defs>
                    <path className="chart-area" d={`M${chartPoints.replaceAll(' ', ' L')} L504,152 L0,152 Z`} />
                    <polyline className="chart-line" points={chartPoints} />
                  </svg>
                </div>
                <div className="chart-x-labels"><span>Apr 21</span><span>Apr 28</span><span>May 5</span><span>May 12</span><span>May 19</span></div>
                <div className="range-selector" aria-label="Chart time range">
                  {['1D', '1W', '1M', '3M', '1Y', 'ALL'].map((item) => <button key={item} className={range === item ? 'selected' : ''} onClick={() => setRange(item)}>{item}</button>)}
                </div>
              </article>

              <article className="card allocation-card">
                <div className="section-title-row"><div><h2>Portfolio allocation</h2><p className="muted">Your investments by asset</p></div><button className="subtle-icon-button" aria-label="Allocation options"><Icon name="dots" size={19} /></button></div>
                <div className="allocation-visual">
                  <svg viewBox="0 0 120 120" role="img" aria-label="Asset allocation: stocks 68%, ETFs 22%, cash 10%">
                    <circle className="donut-track" cx="60" cy="60" r="46" />
                    <circle className="donut-segment stocks-segment" cx="60" cy="60" r="46" />
                    <circle className="donut-segment etf-segment" cx="60" cy="60" r="46" />
                    <circle className="donut-segment cash-segment" cx="60" cy="60" r="46" />
                  </svg>
                  <div className="donut-label"><strong>12</strong><span>holdings</span></div>
                </div>
                <div className="allocation-legend">
                  <div><span className="legend-name"><i className="legend-dot stocks" />Stocks</span><strong>68% <small>$84,723</small></strong></div>
                  <div><span className="legend-name"><i className="legend-dot etfs" />ETFs</span><strong>22% <small>$27,410</small></strong></div>
                  <div><span className="legend-name"><i className="legend-dot cash" />Cash</span><strong>10% <small>$12,459</small></strong></div>
                </div>
              </article>
            </section>

            <section className="lower-grid">
              <article className="card watchlist-card">
                <div className="section-title-row"><div><h2>Watchlist</h2><p className="muted">Keep an eye on your favorites</p></div><button className="text-button" onClick={() => navigate('Watchlist')}>View all <span>→</span></button></div>
                <div className="watchlist-table">
                  <div className="table-header"><span>ASSET</span><span>PRICE</span><span>24H CHANGE</span><span /></div>
                  {filteredStocks.length > 0 ? filteredStocks.map((stock) => (
                    <div className="stock-row" key={stock.symbol}>
                      <div className="stock-name"><span className={`stock-logo ${stock.color}`}>{stock.initials}</span><span><strong>{stock.symbol}</strong><small>{stock.name}</small></span></div>
                      <strong className="stock-price">{stock.price}</strong>
                      <span className={`change ${stock.trend}`}>{stock.change}</span>
                      <svg className={`row-sparkline ${stock.trend}`} viewBox="0 0 70 26" preserveAspectRatio="none" aria-hidden="true"><polyline points={stock.trend === 'up' ? '0,21 9,15 18,18 28,10 38,15 48,6 58,11 70,3' : '0,4 9,9 18,6 28,15 38,10 48,20 58,16 70,24'} /></svg>
                    </div>
                  )) : <p className="empty-search">No watchlist stocks match “{query}”.</p>}
                </div>
              </article>

              <article className="card movers-card">
                <div className="section-title-row"><div><h2>Market movers</h2><p className="muted">Biggest moves today</p></div><button className="subtle-icon-button" aria-label="Market movers options"><Icon name="dots" size={19} /></button></div>
                <div className="movers-tabs"><button className={moverFilter === 'gainers' ? 'selected' : ''} onClick={() => setMoverFilter('gainers')}>Top gainers</button><button className={moverFilter === 'losers' ? 'selected' : ''} onClick={() => setMoverFilter('losers')}>Top losers</button></div>
                <div className="mover-list">
                  {visibleMovers.map((mover) => <div className="mover-row" key={mover.symbol}><span className={`mover-icon ${mover.trend}`}><Icon name="arrow" size={15} /></span><span className="mover-name"><strong>{mover.symbol}</strong><small>{mover.name}</small></span><span className="mover-price"><strong className={`change ${mover.trend}`}>{mover.change}</strong><small>{mover.price}</small></span></div>)}
                </div>
              </article>
            </section>

            <section className="bottom-grid">
              <article className="card regime-card">
                <div className="section-title-row"><div><h2>Market regime</h2><p className="muted">AI-powered market snapshot</p></div><span className="regime-status">UPDATED</span></div>
                <div className="regime-summary"><span className="regime-icon">✦</span><div><strong>Risk-on, cautiously</strong><p>Momentum is positive, led by large-cap tech. Keep an eye on upcoming inflation data.</p></div></div>
                <div className="regime-metrics"><div><span>Sentiment</span><strong className="sentiment-value">Bullish <i>72</i></strong></div><div><span>Volatility (VIX)</span><strong>18.42 <small className="change down">+2.1%</small></strong></div><div><span>Trend strength</span><strong>Moderate</strong></div></div>
              </article>
              <article className="card news-card">
                <div className="section-title-row"><div><h2>Latest news</h2><p className="muted">The stories moving markets</p></div><button className="text-button" onClick={() => navigate('News')}>View all <span>→</span></button></div>
                <div className="news-list">{news.map((item) => <article className="news-item" key={item.source}><div className="news-meta"><strong>{item.source}</strong><span>·</span><span>{item.time}</span><span className="news-category">{item.category}</span></div><h3>{item.title}</h3></article>)}</div>
              </article>
            </section>
            <footer className="dashboard-footer"><span>Market data is delayed by 15 minutes. For informational purposes only.</span><span>Made for smarter investing <span className="footer-heart">♥</span></span></footer>
          </div>
        ) : activePage === 'Stock Analysis' ? (
          <StockAnalysis watchlist={watchlist} onToggleWatchlist={toggleWatchlist} />
        ) : (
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
