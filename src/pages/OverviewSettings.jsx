import { useState } from 'react'
import { OVERVIEW_OBSERVATION_CATEGORIES, OVERVIEW_WIDGETS, normalizeOverviewConfig } from './overviewRegistry.js'
import { t } from '../i18n.js'

function move(items, index, direction) {
  const target = index + direction
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

export default function OverviewSettings({ config, onSave, onReset }) {
  const [draft, setDraft] = useState(() => normalizeOverviewConfig(config))
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  function update(patch) {
    setDraft((current) => normalizeOverviewConfig({ ...current, ...patch }))
    setNotice('')
  }

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    const saved = await onSave(draft)
    setSaving(false)
    setNotice(t(saved ? 'overview.settings.saved' : 'overview.settings.saveFailed'))
  }

  async function reset() {
    setSaving(true)
    const saved = await onReset()
    setSaving(false)
    if (saved) {
      setDraft(normalizeOverviewConfig(null))
      setNotice(t('overview.settings.reset'))
    } else {
      setNotice(t('overview.settings.saveFailed'))
    }
  }

  function toggleListValue(key, value, checked) {
    const values = new Set(draft[key])
    if (checked) values.add(value)
    else values.delete(value)
    update({ [key]: [...values] })
  }

  return (
    <form className="settings-placeholder overview-settings" onSubmit={save}>
      <header className="settings-manager-heading">
        <div>
          <h2>{t('Overview')}</h2>
          <p>{t('overview.settings.description')}</p>
        </div>
      </header>

      <section className="settings-config-group">
        <h3>{t('overview.settings.widgets')}</h3>
        <div className="settings-option-list">
          {draft.widgetOrder.map((id, index) => {
            const widget = OVERVIEW_WIDGETS.find((item) => item.id === id)
            if (!widget) return null
            return (
              <div className="settings-option-row" key={widget.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.visibleWidgets.includes(widget.id)}
                    onChange={(event) => toggleListValue('visibleWidgets', widget.id, event.target.checked)}
                  />
                  <span><strong>{t(widget.labelKey)}</strong><small>{t(widget.descriptionKey)}</small></span>
                </label>
                <span className="settings-order">{index + 1}</span>
                <div className="settings-row-actions">
                  <button type="button" aria-label={`${t('Move')} ${t(widget.labelKey)} ${t('up')}`} disabled={index === 0} onClick={() => update({ widgetOrder: move(draft.widgetOrder, index, -1) })}>↑</button>
                  <button type="button" aria-label={`${t('Move')} ${t(widget.labelKey)} ${t('down')}`} disabled={index === draft.widgetOrder.length - 1} onClick={() => update({ widgetOrder: move(draft.widgetOrder, index, 1) })}>↓</button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="settings-config-group">
        <h3>{t('overview.settings.layout')}</h3>
        <label className="overview-setting-select">{t('Density')}
          <select value={draft.density} onChange={(event) => update({ density: event.target.value })}>
            <option value="cozy">{t('Cozy')}</option>
            <option value="compact">{t('Compact')}</option>
          </select>
        </label>
      </section>

      <section className="settings-config-group">
        <h3>{t('overview.settings.watchlist')}</h3>
        <div className="settings-inline-fields">
          <label>{t('overview.settings.rows')}
            <select value={draft.watchlistCount} onChange={(event) => update({ watchlistCount: Number(event.target.value) })}>
              {[3, 5, 10].map((value) => <option value={value} key={value}>{value}</option>)}
            </select>
          </label>
          <label>{t('Sort')}
            <select value={draft.watchlistSort} onChange={(event) => update({ watchlistSort: event.target.value })}>
              <option value="watchlist">{t('overview.sort.watchlist')}</option>
              <option value="gainers">{t('overview.sort.gainers')}</option>
              <option value="losers">{t('overview.sort.losers')}</option>
              <option value="largestMove">{t('overview.sort.largestMove')}</option>
            </select>
          </label>
        </div>
      </section>

      <section className="settings-config-group">
        <h3>{t('overview.settings.news')}</h3>
        <div className="settings-inline-fields">
          <label>{t('overview.settings.stories')}
            <select value={draft.newsCount} onChange={(event) => update({ newsCount: Number(event.target.value) })}>
              {[3, 5, 10].map((value) => <option value={value} key={value}>{value}</option>)}
            </select>
          </label>
          <label>{t('overview.settings.perTicker')}
            <select value={draft.newsPerTicker} onChange={(event) => update({ newsPerTicker: Number(event.target.value) })}>
              {[1, 2, 3].map((value) => <option value={value} key={value}>{value}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="settings-config-group">
        <h3>{t('overview.settings.researchWatch')}</h3>
        <label className="overview-setting-select">{t('overview.settings.companies')}
          <select value={draft.researchCount} onChange={(event) => update({ researchCount: Number(event.target.value) })}>
            {[3, 5, 10].map((value) => <option value={value} key={value}>{value}</option>)}
          </select>
        </label>
        <div className="settings-metric-list">
          {OVERVIEW_OBSERVATION_CATEGORIES.map(({ id, labelKey }) => (
            <label key={id}><input type="checkbox" checked={draft.researchDimensions.includes(id)} onChange={(event) => toggleListValue('researchDimensions', id, event.target.checked)} />{t(labelKey)}</label>
          ))}
        </div>
      </section>

      <section className="settings-config-group">
        <h3>{t('overview.settings.observations')}</h3>
        <div className="settings-metric-list">
          {OVERVIEW_OBSERVATION_CATEGORIES.map(({ id, labelKey }) => (
            <label key={id}><input type="checkbox" checked={draft.observationCategories.includes(id)} onChange={(event) => toggleListValue('observationCategories', id, event.target.checked)} />{t(labelKey)}</label>
          ))}
        </div>
      </section>

      {notice && <p className="settings-message" role="status">{notice}</p>}
      <footer className="settings-editor-footer">
        <button type="button" className="settings-secondary" disabled={saving} onClick={reset}>{t('Reset')}</button>
        <span />
        <button type="submit" className="settings-primary" disabled={saving}>{t('Save')}</button>
      </footer>
    </form>
  )
}
