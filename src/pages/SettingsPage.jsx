import { useEffect, useMemo, useState } from 'react'
import {
  FINANCIAL_ROWS,
  FUNDAMENTAL_METRICS,
  STOCK_ANALYSIS_SECTIONS,
  TECHNICAL_METRICS,
  stockAnalysisProfileService,
} from '../services/stockAnalysisProfileService.js'
import './SettingsPage.css'
import { useAuth } from '../auth/AuthContext.jsx'
import { authService } from '../services/authService.js'

const CATEGORIES = [
  'My Profile',
  'Appearance',
  'Stock Analysis Profiles',
  'Stock Universe',
  'Watchlist',
  'Data & Refresh',
  'Privacy & Security',
  'Security',
  'Administration',
]
const BASE_OPTIONS = [
  ['standard', 'Standard'],
  ['long-term-investor', 'Long-term Investor'],
  ['growth-research', 'Growth Research'],
  ['value-research', 'Value Research'],
  ['technical-analysis', 'Technical Analysis'],
  ['earnings-review', 'Earnings Review'],
  ['blank', 'Blank Profile'],
]

function clone(value) {
  return structuredClone(value)
}

function initialProfile(service, profileId, baseId) {
  const source = profileId
    ? service.getProfile(profileId)
    : baseId === 'blank'
      ? {
          name: '',
          description: '',
          config: {
            ...service.getProfile('standard').config,
            sections: [],
            fundamentalMetrics: [],
            financialRows: [],
            technicalMetrics: [],
          },
        }
      : service.getProfile(baseId || 'standard')
  const result = source ? clone(source) : clone(service.getProfile('standard'))
  if (!profileId) {
    result.id = ''
    result.name = ''
    result.description = ''
    result.isDefault = false
    result.builtIn = false
  } else {
    result.isDefault = service.getDefaultProfile()?.id === profileId
  }
  return result
}

function move(items, index, destination) {
  if (index < 0 || index >= items.length || destination < 0 || destination >= items.length) return items
  const reordered = [...items]
  const [item] = reordered.splice(index, 1)
  reordered.splice(destination, 0, item)
  return reordered
}

function AdministrationPanel() {
  const [pending, setPending] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    authService.listPendingProfiles().then(setPending).catch((loadError) => setError(loadError.message))
  }, [])
  return (
    <div className="settings-placeholder">
      <h2>Access Requests</h2>
      <p className="settings-message">Secure administrator action requires server-side configuration.</p>
      {error && <p className="settings-error" role="alert">{error}</p>}
      {pending.length === 0 ? <p>No pending access requests.</p> : (
        <table className="settings-profile-table">
          <thead><tr><th>Name</th><th>Request date</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{pending.map((item) => <tr key={item.id}><th>{item.display_name || `${item.first_name || ''} ${item.last_name || ''}`.trim() || 'Unnamed account'}</th><td>{item.created_at ? new Date(item.created_at).toLocaleDateString() : 'Unavailable'}</td><td>{item.account_status}</td><td><button type="button" disabled>Approve</button> <button type="button" disabled>Reject</button></td></tr>)}</tbody>
        </table>
      )}
    </div>
  )
}

function ProfileEditor({ service, profileId, onCancel, onSaved }) {
  const [baseId, setBaseId] = useState('standard')
  const [draft, setDraft] = useState(() => initialProfile(service, profileId, 'standard'))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Sections')
  const [expanded, setExpanded] = useState(true)
  const [draggedSection, setDraggedSection] = useState(null)
  const [dirty, setDirty] = useState(!profileId)

  const enabledSections = useMemo(() => new Set(draft.config.sections), [draft.config.sections])
  const sectionList = draft.config.sectionOrder
    .filter((id) => enabledSections.has(id))
    .map((id) => STOCK_ANALYSIS_SECTIONS.find((section) => section.id === id))
    .filter((section) => section && section.label.toLowerCase().includes(search.toLowerCase()))

  function updateDraft(updater) {
    setDraft((current) => updater(clone(current)))
    setDirty(true)
    setNotice('')
  }

  function toggleId(key, id, enabled) {
    updateDraft((next) => {
      const current = new Set(next.config[key])
      if (enabled) current.add(id)
      else current.delete(id)
      next.config[key] = (key === 'sections' ? next.config.sectionOrder : next.config[key])
        .filter((item) => current.has(item))
      if (key === 'sections' && enabled && !next.config.sectionOrder.includes(id)) next.config.sectionOrder.push(id)
      if (key === 'sections' && !enabled && next.config.defaultSection === id) {
        next.config.defaultSection = next.config.sections[0] ?? id
      }
      return next
    })
  }

  function reorderSection(sectionId, direction) {
    updateDraft((next) => {
      const enabled = next.config.sectionOrder.filter((id) => next.config.sections.includes(id))
      const enabledIndex = enabled.indexOf(sectionId)
      const target = direction === 'top' ? 0
        : direction === 'bottom' ? enabled.length - 1
          : enabledIndex + direction
      if (target < 0 || target >= enabled.length) return next
      const after = move(enabled, enabledIndex, target)
      const disabled = next.config.sectionOrder.filter((id) => !next.config.sections.includes(id))
      const order = [...after, ...disabled]
      next.config.sectionOrder = order
      return next
    })
  }

  function requestCancel() {
    if (dirty && !window.confirm('Discard unsaved profile changes?')) return
    onCancel()
  }

  useEffect(() => {
    const handleNavigation = (event) => {
      if (dirty && !window.confirm('Discard unsaved profile changes?')) event.preventDefault()
    }
    const handleUnload = (event) => {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('marketpilot:before-navigate', handleNavigation)
    window.addEventListener('beforeunload', handleUnload)
    return () => {
      window.removeEventListener('marketpilot:before-navigate', handleNavigation)
      window.removeEventListener('beforeunload', handleUnload)
    }
  }, [dirty])

  function save(asNew = false) {
    try {
      const saved = asNew
        ? service.createProfile({ ...draft, isDefault: draft.isDefault })
        : service.updateProfile(draft)
      if (draft.isDefault) service.setDefaultProfile(saved.id)
      else if (service.getDefaultProfile()?.id === saved.id) service.setDefaultProfile('standard')
      setDirty(false)
      setNotice('Profile saved.')
      onSaved(saved.id)
    } catch (saveError) {
      setError(saveError.message)
    }
  }

  function reset() {
    if (!window.confirm('Reset this profile to its selected base?')) return
    const savedProfile = profileId ? service.getProfile(profileId) : null
    const resetDraft = savedProfile?.builtIn
      ? service.resetBuiltInProfile(profileId)
      : initialProfile(service, null, profileId ? 'standard' : baseId)
    resetDraft.name = savedProfile?.name ?? draft.name
    resetDraft.description = savedProfile?.description ?? draft.description
    resetDraft.isDefault = profileId === service.getDefaultProfile()?.id
    setDraft(resetDraft)
    setDirty(true)
    setError('')
    setNotice('Profile settings reset to the selected base. Save to keep the changes.')
  }

  function selectBase(value) {
    setBaseId(value)
    const next = initialProfile(service, null, value)
    setDraft((current) => ({
      ...next,
      name: current.name,
      description: current.description,
      isDefault: current.isDefault,
    }))
    setDirty(true)
  }

  const metrics = category === 'Fundamentals' ? FUNDAMENTAL_METRICS
    : category === 'Financial rows' ? FINANCIAL_ROWS
      : category === 'Technical metrics' ? TECHNICAL_METRICS.map((id) => ({ id, label: id, group: 'Technical Analysis' }))
        : []
  const configKey = category === 'Fundamentals' ? 'fundamentalMetrics'
    : category === 'Financial rows' ? 'financialRows' : 'technicalMetrics'
  const visibleMetrics = metrics.filter((metric) => `${metric.group} ${metric.label}`.toLowerCase().includes(search.toLowerCase()))
  const groupedMetrics = Object.groupBy
    ? Object.groupBy(visibleMetrics, (metric) => metric.group)
    : visibleMetrics.reduce((groups, metric) => ({ ...groups, [metric.group]: [...(groups[metric.group] || []), metric] }), {})

  return (
    <div className="settings-editor">
      <div className="settings-editor-header">
        <div><p className="eyebrow">STOCK ANALYSIS PROFILES</p><h2>{profileId ? 'Edit profile' : 'Create profile'}</h2></div>
        <span className={dirty ? 'settings-dirty' : 'settings-saved'}>{dirty ? 'Unsaved changes' : 'Saved'}</span>
      </div>
      <div className="settings-editor-grid">
        <aside className="settings-editor-side">
          <label>Profile name<input maxLength="48" value={draft.name} onChange={(event) => updateDraft((next) => ({ ...next, name: event.target.value }))} /></label>
          <label>Description<textarea rows="3" value={draft.description} onChange={(event) => updateDraft((next) => ({ ...next, description: event.target.value }))} /></label>
          {!profileId && <label>Base profile<select value={baseId} onChange={(event) => selectBase(event.target.value)}>{BASE_OPTIONS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
          <label className="settings-check"><input type="checkbox" checked={draft.id === service.getDefaultProfile()?.id || draft.isDefault === true} onChange={(event) => updateDraft((next) => ({ ...next, isDefault: event.target.checked }))} /> Set as default</label>
          <nav aria-label="Profile editor sections">
            {['Sections', 'Fundamentals', 'Financial rows', 'Technical metrics', 'Chart and tables', 'Explanations and news', 'Analysis visibility'].map((item) => (
              <button type="button" className={category === item ? 'selected' : ''} key={item} onClick={() => setCategory(item)}>{item}</button>
            ))}
          </nav>
          <button type="button" className="settings-secondary" onClick={requestCancel}>Cancel</button>
        </aside>
        <section className="settings-editor-main">
          <div className="settings-editor-tools">
            <label>Search settings<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a setting" /></label>
            <button type="button" onClick={() => setExpanded((value) => !value)}>{expanded ? 'Collapse all' : 'Expand all'}</button>
          </div>
          {category === 'Sections' && (
            <section className="settings-config-group">
              <div className="settings-group-heading"><h3>Enabled sections and order</h3><span>Move buttons are keyboard-accessible alternatives to drag and drop.</span></div>
              <div className="settings-option-list">
                {STOCK_ANALYSIS_SECTIONS.filter((section) => section.label.toLowerCase().includes(search.toLowerCase())).map((section) => {
                  const enabled = enabledSections.has(section.id)
                  const order = sectionList.findIndex((item) => item.id === section.id) + 1
                  return (
                    <div className="settings-option-row" key={section.id}
                      draggable={enabled}
                      onDragStart={() => setDraggedSection(section.id)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={() => {
                        if (!draggedSection || draggedSection === section.id) return
                        updateDraft((next) => {
                          const ordered = next.config.sectionOrder.filter((id) => next.config.sections.includes(id))
                          const from = ordered.indexOf(draggedSection)
                          const to = ordered.indexOf(section.id)
                          const nextEnabled = move(ordered, from, to)
                          next.config.sectionOrder = [...nextEnabled, ...next.config.sectionOrder.filter((id) => !next.config.sections.includes(id))]
                          return next
                        })
                        setDraggedSection(null)
                      }}>
                      <label><input type="checkbox" checked={enabled} onChange={(event) => toggleId('sections', section.id, event.target.checked)} /><span>{section.label}</span></label>
                      {enabled && <><span className="settings-order">#{order}</span><div className="settings-row-actions">
                        <button type="button" aria-label={`Move ${section.label} up`} onClick={() => reorderSection(section.id, -1)}>↑</button>
                        <button type="button" aria-label={`Move ${section.label} down`} onClick={() => reorderSection(section.id, 1)}>↓</button>
                        <button type="button" aria-label={`Move ${section.label} to top`} onClick={() => reorderSection(section.id, 'top')}>Top</button>
                        <button type="button" aria-label={`Move ${section.label} to bottom`} onClick={() => reorderSection(section.id, 'bottom')}>Bottom</button>
                      </div></>}
                    </div>
                  )
                })}
              </div>
            </section>
          )}
          {metrics.length > 0 && expanded && Object.entries(groupedMetrics).map(([group, groupMetrics]) => (
            <section className="settings-config-group" key={group}>
              <div className="settings-group-heading"><h3>{group}</h3><div>
                <button type="button" onClick={() => updateDraft((next) => { next.config[configKey] = [...new Set([...next.config[configKey], ...groupMetrics.map(({ id }) => id)])]; return next })}>Select all in section</button>
                <button type="button" onClick={() => updateDraft((next) => { next.config[configKey] = next.config[configKey].filter((id) => !groupMetrics.some((metric) => metric.id === id)); return next })}>Clear section</button>
              </div></div>
              <div className="settings-metric-list">{groupMetrics.map((metric) => (
                <div className="settings-editable-metric" key={metric.id}>
                  <label><input type="checkbox" checked={draft.config[configKey].includes(metric.id)} onChange={(event) => toggleId(configKey, metric.id, event.target.checked)} />{metric.label}</label>
                  {category === 'Financial rows' && <span>
                    <button type="button" aria-label={`Move ${metric.label} up`} disabled={!draft.config.financialRows.includes(metric.id) || draft.config.financialRows.indexOf(metric.id) === 0} onClick={() => updateDraft((next) => { next.config.financialRows = move(next.config.financialRows, next.config.financialRows.indexOf(metric.id), next.config.financialRows.indexOf(metric.id) - 1); return next })}>↑</button>
                    <button type="button" aria-label={`Move ${metric.label} down`} disabled={!draft.config.financialRows.includes(metric.id) || draft.config.financialRows.indexOf(metric.id) === draft.config.financialRows.length - 1} onClick={() => updateDraft((next) => { next.config.financialRows = move(next.config.financialRows, next.config.financialRows.indexOf(metric.id), next.config.financialRows.indexOf(metric.id) + 1); return next })}>↓</button>
                  </span>}
                </div>
              ))}</div>
            </section>
          ))}
          {category === 'Chart and tables' && expanded && (
            <section className="settings-config-group">
              <h3>Chart defaults</h3>
              <div className="settings-inline-fields">
                <label>Default range<select value={draft.config.chart.range} onChange={(event) => updateDraft((next) => { next.config.chart.range = event.target.value; return next })}>{['1D', '1W', '1M', '3M', '6M', '1Y', '5Y'].map((range) => <option key={range}>{range}</option>)}</select></label>
                <label>Default mode<select value={draft.config.chart.mode} onChange={(event) => updateDraft((next) => { next.config.chart.mode = event.target.value; return next })}><option value="line">Line</option><option value="candles">Candlesticks</option></select></label>
                <label>Density<select value={draft.config.density} onChange={(event) => updateDraft((next) => { next.config.density = event.target.value; return next })}><option value="cozy">Cozy</option><option value="compact">Compact</option></select></label>
                <label>Default landing section<select value={draft.config.defaultSection} onChange={(event) => updateDraft((next) => {
                  next.config.defaultSection = event.target.value
                  if (!next.config.sections.includes(event.target.value)) {
                    next.config.sections.push(event.target.value)
                    next.config.sectionOrder.push(event.target.value)
                  }
                  return next
                })}>{STOCK_ANALYSIS_SECTIONS.map((section) => <option key={section.id} value={section.id}>{section.label}</option>)}</select></label>
              </div>
              <div className="settings-metric-list">{Object.entries(draft.config.chart).filter(([key, value]) => key.startsWith('show') && typeof value === 'boolean').map(([key, checked]) => <label key={key}><input type="checkbox" checked={checked} onChange={(event) => updateDraft((next) => { next.config.chart[key] = event.target.checked; return next })} />{key.replace(/^show/, 'Show ').replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</label>)}</div>
              <h3>Financial table options</h3>
              <div className="settings-metric-list">{Object.entries(draft.config.financials).map(([key, checked]) => <label key={key}><input type="checkbox" checked={checked} onChange={(event) => updateDraft((next) => { next.config.financials[key] = event.target.checked; return next })} />{key}</label>)}</div>
              <h3>Chart overlays (not implemented)</h3>
              <div className="settings-metric-list">{['SMA20 overlay', 'SMA50 overlay', 'SMA200 overlay'].map((item) => <label key={item}><input type="checkbox" disabled />{item} · unavailable</label>)}</div>
            </section>
          )}
          {category === 'Explanations and news' && expanded && (
            <section className="settings-config-group">
              <h3>Explanation visibility</h3>
              <div className="settings-inline-fields">{['fundamentals', 'technicals'].map((key) => <label key={key}>{key}<select value={draft.config.explanations[key]} onChange={(event) => updateDraft((next) => { next.config.explanations[key] = event.target.value; return next })}><option value="always">Always visible</option><option value="on-click">On click</option><option value="hidden">Hidden</option></select></label>)}</div>
              <h3>News options</h3>
              <div className="settings-inline-fields"><label>Maximum stories<select value={draft.config.news.maxStories} onChange={(event) => updateDraft((next) => { next.config.news.maxStories = Number(event.target.value); return next })}>{[5, 10, 20].map((value) => <option key={value}>{value}</option>)}</select></label><label>Sort<select value={draft.config.news.sort} onChange={(event) => updateDraft((next) => { next.config.news.sort = event.target.value; return next })}><option value="newest">Newest</option><option value="relevance">Relevance</option></select></label></div>
              <div className="settings-metric-list">{Object.entries(draft.config.news).filter(([, value]) => typeof value === 'boolean').map(([key, checked]) => <label key={key}><input type="checkbox" checked={checked} onChange={(event) => updateDraft((next) => { next.config.news[key] = event.target.checked; return next })} />{key.replace(/^show/, 'Show ').replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</label>)}</div>
            </section>
          )}
          {category === 'Analysis visibility' && expanded && (
            <section className="settings-config-group">
              <h3>MarketPilot analysis presentation</h3>
              <p>These controls affect presentation only; analysis rules and scores are unchanged.</p>
              <div className="settings-metric-list">{Object.entries(draft.config.analysis).map(([key, checked]) => <label key={key}><input type="checkbox" checked={checked} onChange={(event) => updateDraft((next) => { next.config.analysis[key] = event.target.checked; return next })} />{key}</label>)}</div>
            </section>
          )}
          <section className="settings-layout-outline" aria-label="Live layout outline">
            <h3>Layout outline</h3>
            <ol>{draft.config.sectionOrder.filter((id) => draft.config.sections.includes(id)).map((id) => <li key={id}>{STOCK_ANALYSIS_SECTIONS.find((section) => section.id === id)?.label}</li>)}</ol>
          </section>
          {error && <p className="settings-error" role="alert">{error}</p>}
          {notice && <p className="settings-message" role="status">{notice}</p>}
        </section>
      </div>
      <div className="settings-editor-footer">
        <button type="button" className="settings-secondary" onClick={reset}>Reset</button>
        <span />
        <button type="button" className="settings-secondary" onClick={() => save(true)}>Save as New</button>
        <button type="button" className="settings-primary" onClick={() => save(false)}>Save</button>
      </div>
    </div>
  )
}

export default function SettingsPage({ initialSection = 'Stock Analysis Profiles', onOpenStockAnalysis }) {
  const { authUser, profile, preferences, isAdmin, setPreferencesLocally, refreshAccount } = useAuth()
  const [service] = useState(() => {
    stockAnalysisProfileService.load()
    return stockAnalysisProfileService
  })
  const [revision, setRevision] = useState(0)
  const [category, setCategory] = useState(initialSection)
  const [editingId, setEditingId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [message, setMessage] = useState('')
  const profiles = service.getProfiles()
  const activeProfile = service.getActiveProfile()
  const defaultProfile = service.getDefaultProfile()
  void revision

  function refresh(text = '') {
    setRevision((value) => value + 1)
    setMessage(text)
  }

  function action(fn, success) {
    try {
      fn()
      refresh(success)
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function savePreferences(next) {
    try {
      const saved = await authService.updatePreferences(authUser.id, next)
      setPreferencesLocally(saved)
      setMessage('Preferences saved.')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      await authService.updateProfile(authUser.id, {
        first_name: form.get('first_name'),
        last_name: form.get('last_name'),
        display_name: form.get('display_name'),
        country: form.get('country'),
        timezone: form.get('timezone'),
      })
      await refreshAccount()
      setMessage('Profile saved.')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function changePassword(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = form.get('password')
    const confirm = form.get('confirm_password')
    if (String(password).length < 8) {
      setMessage('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setMessage('Passwords do not match.')
      return
    }
    try {
      const { error } = await authService.updatePassword(String(password))
      if (error) throw error
      setMessage('Password updated.')
    } catch (error) {
      setMessage(error.message)
    }
  }

  async function changeEmail(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    try {
      const { error } = await authService.updateEmail(String(form.get('email')).trim())
      if (error) throw error
      setMessage('Email change requested. Confirm it through the verification link.')
    } catch (error) {
      setMessage(error.message)
    }
  }

  return (
    <main className="settings-page">
      <header className="settings-page-heading"><div><p className="eyebrow">MARKETPILOT WORKSPACE</p><h1>Settings</h1><p>Manage your workspace preferences. Profile layouts currently persist in this browser.</p></div></header>
      <div className="settings-shell">
        <nav className="settings-categories" aria-label="Settings categories">
          {CATEGORIES.filter((item) => item !== 'Administration' || isAdmin).map((item) => <button type="button" className={category === item ? 'selected' : ''} key={item} onClick={() => setCategory(item)}>{item}</button>)}
        </nav>
        <section className="settings-content">
          {category === 'My Profile' ? (
            <div className="settings-placeholder account-settings">
              <h2>My Profile</h2>
              <form onSubmit={saveProfile}>
                <div className="settings-inline-fields">
                  <label>First name<input name="first_name" defaultValue={profile?.first_name || ''} maxLength="50" /></label>
                  <label>Last name<input name="last_name" defaultValue={profile?.last_name || ''} maxLength="50" /></label>
                </div>
                <label>Display name<input name="display_name" defaultValue={profile?.display_name || ''} maxLength="50" /></label>
                <label>Email<input value={authUser?.email || ''} readOnly /></label>
                <div className="settings-inline-fields">
                  <label>Country<input name="country" defaultValue={profile?.country || ''} maxLength="80" /></label>
                  <label>Timezone<input name="timezone" defaultValue={profile?.timezone || ''} maxLength="80" /></label>
                </div>
                <div className="settings-inline-fields">
                  <label>Member since<input value={profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : 'Unavailable'} readOnly /></label>
                  <label>Account status<input value={profile?.account_status || 'Unavailable'} readOnly /></label>
                </div>
                <button className="settings-primary" type="submit">Save Profile</button>
              </form>
            </div>
          ) : category === 'Appearance' ? (
            <div className="settings-placeholder account-settings">
              <h2>Appearance</h2>
              <div className="settings-inline-fields">
                <label>Theme<select value={preferences?.theme || 'system'} onChange={(event) => savePreferences({ theme: event.target.value })}><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select></label>
                <label>Density<select value={preferences?.density || 'cozy'} onChange={(event) => savePreferences({ density: event.target.value })}><option value="cozy">Cozy</option><option value="compact">Compact</option></select></label>
              </div>
              <div className="settings-inline-fields">
                <label>Language<select value={preferences?.language || 'en'} onChange={(event) => savePreferences({ language: event.target.value })}><option value="en">English</option><option value="nl-BE">Dutch (Belgium)</option></select></label>
                <label>Preferred currency<select value={preferences?.preferred_currency || 'native'} onChange={(event) => savePreferences({ preferred_currency: event.target.value })}><option value="USD">USD</option><option value="EUR">EUR</option><option value="native">Native</option></select></label>
              </div>
              <p className="settings-message">Currency preference is preserved only. MarketPilot does not perform implicit currency conversion.</p>
            </div>
          ) : category === 'Security' ? (
            <div className="settings-placeholder account-settings">
              <h2>Security</h2>
              <form onSubmit={changePassword}>
                <div className="settings-inline-fields"><label>New password<input name="password" type="password" autoComplete="new-password" maxLength="128" /></label><label>Confirm password<input name="confirm_password" type="password" autoComplete="new-password" maxLength="128" /></label></div>
                <button className="settings-primary" type="submit">Change Password</button>
              </form>
              <form onSubmit={changeEmail}>
                <label>Change email<input name="email" type="email" defaultValue={authUser?.email || ''} maxLength="254" /></label>
                <button className="settings-secondary" type="submit">Change Email</button>
              </form>
              <button className="settings-secondary" type="button" onClick={() => authService.signOut()}>Sign Out</button>
            </div>
          ) : category === 'Administration' && isAdmin ? (
            <AdministrationPanel />
          ) : category !== 'Stock Analysis Profiles' ? (
            <div className="settings-placeholder"><h2>{category}</h2><p>This settings category is not implemented yet.</p></div>
          ) : editingId || creating ? (
            <ProfileEditor
              key={editingId || 'new-profile'}
              service={service}
              profileId={editingId}
              onCancel={() => { setEditingId(null); setCreating(false) }}
              onSaved={() => { setEditingId(null); setCreating(false); refresh('Profile saved.') }}
            />
          ) : (
            <>
              <div className="settings-manager-heading">
                <div><h2>Stock Analysis Profiles</h2><p>Choose and manage presentation layouts. Profiles never change data sources or calculations.</p></div>
                <button type="button" className="settings-primary" onClick={() => setCreating(true)}>Create profile</button>
              </div>
              {message && <p className="settings-message" role="status">{message}</p>}
              <div className="settings-summary"><span>Active: <strong>{activeProfile?.name}</strong></span><span>Default: <strong>{defaultProfile?.name}</strong></span></div>
              <div className="settings-profile-table-wrap">
                <table className="settings-profile-table">
                  <thead><tr><th>Profile</th><th>Type</th><th>Default</th><th>Last modified</th><th>Sections</th><th>Actions</th></tr></thead>
                  <tbody>{profiles.map((profile) => (
                    <tr key={profile.id}>
                      <th scope="row"><strong>{profile.name}</strong><small>{profile.description}</small></th>
                      <td>{profile.builtIn ? 'Built-in' : 'Custom'}</td>
                      <td>{profile.id === defaultProfile?.id ? 'Default' : '—'}</td>
                      <td>{profile.updatedAt ? new Date(profile.updatedAt).toLocaleDateString() : 'Built-in'}</td>
                      <td>{profile.config.sections.length}</td>
                      <td><div className="settings-actions">
                        <button type="button" onClick={() => { setEditingId(profile.id); setCreating(false) }}>Edit</button>
                        <button type="button" onClick={() => action(() => service.duplicateProfile(profile.id), 'Profile duplicated.')}>Duplicate</button>
                        <button type="button" onClick={() => {
                          const name = window.prompt('New profile name', profile.name)
                          if (name !== null) action(() => service.renameProfile(profile.id, name), 'Profile renamed.')
                        }}>Rename</button>
                        <button type="button" onClick={() => action(() => service.setDefaultProfile(profile.id), 'Default profile updated.')}>Set default</button>
                        {profile.builtIn
                          ? <button type="button" onClick={() => action(() => service.resetBuiltInProfile(profile.id), 'Built-in profile restored.')}>Reset</button>
                          : <button type="button" onClick={() => {
                            if (window.confirm(`Delete “${profile.name}”?`)) action(() => service.deleteProfile(profile.id), 'Profile deleted.')}
                          }>Delete</button>}
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <div className="settings-manager-footer">
                <button type="button" className="settings-secondary" onClick={() => action(() => service.restoreBuiltInProfiles(), 'Built-in profiles restored.')}>Restore built-in profiles</button>
                <button type="button" className="settings-secondary" onClick={() => action(() => service.restoreStandardProfile(), 'Standard restored and set as default.')}>Restore Standard</button>
                <button type="button" className="settings-secondary" onClick={() => action(() => service.setDefaultProfile('standard'), 'Standard set as default.')}>Set Standard as default</button>
                <button type="button" disabled title="Import and export are not implemented yet.">Import / Export (unavailable)</button>
                <button type="button" onClick={onOpenStockAnalysis}>Open Stock Analysis</button>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}

