import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createStockAnalysisProfileService,
} from '../src/services/stockAnalysisProfileService.js'

class MemoryStorage {
  values = new Map()
  failWrites = false
  getItem(key) { return this.values.get(key) ?? null }
  setItem(key, value) {
    if (this.failWrites) throw new Error('Storage unavailable')
    this.values.set(key, value)
  }
  removeItem(key) { this.values.delete(key) }
}

function createService(storage = new MemoryStorage()) {
  const service = createStockAnalysisProfileService(storage, null, { now: () => '2026-11-30T00:00:00.000Z' })
  service.load()
  return { service, storage }
}

test('built-in profiles provide the required research layouts', () => {
  const { service } = createService()
  const profiles = service.getProfiles()
  assert.deepEqual(profiles.filter((profile) => profile.builtIn).map((profile) => profile.name), [
    'Standard',
    'Long-term Investor',
    'Growth Research',
    'Value Research',
    'Technical Analysis',
    'Earnings Review',
  ])
  assert.equal(service.getProfile('long-term-investor').config.chart.range, '5Y')
  assert.equal(service.getProfile('technical-analysis').config.sections.includes('technicals'), true)
  assert.ok(service.getProfile('growth-research').config.fundamentalMetrics.indexOf('revenueGrowth')
    < service.getProfile('growth-research').config.fundamentalMetrics.indexOf('trailingPe'))
  assert.ok(service.getProfile('value-research').config.fundamentalMetrics.includes('freeCashFlow'))
  assert.equal(service.getProfile('earnings-review').config.sectionOrder[1], 'earnings')
})

test('profile CRUD validates names, preserves defaults and falls back safely on deletion', () => {
  const { service } = createService()
  const blank = structuredClone(service.getProfile('standard').config)
  const created = service.createProfile({ name: ' My View ', description: 'Custom', config: blank })
  assert.equal(created.name, 'My View')
  assert.throws(() => service.createProfile({ name: 'my view', config: blank }), /already exists/)
  assert.throws(() => service.createProfile({ name: '   ', config: blank }), /required/)
  assert.throws(() => service.createProfile({ name: 'Too long', config: { invalid: true } }), /configuration/)
  assert.throws(() => service.deleteProfile('standard'), /cannot be deleted/)

  const duplicate = service.duplicateProfile('standard')
  assert.equal(duplicate.name, 'Standard copy')
  const renamed = service.renameProfile(duplicate.id, 'My Duplicate')
  assert.equal(renamed.name, 'My Duplicate')
  service.setDefaultProfile(created.id)
  service.setActiveProfile(created.id)
  assert.equal(service.getDefaultProfile().id, created.id)
  assert.equal(service.getActiveProfile().id, created.id)
  service.deleteProfile(created.id)
  assert.equal(service.getDefaultProfile().id, 'standard')
  assert.equal(service.getActiveProfile().id, 'standard')
  assert.equal(service.getProfiles().some((profile) => profile.id === duplicate.id), true)
})

test('profiles persist across service instances and schema migration keeps valid profiles', () => {
  const { service, storage } = createService()
  const created = service.createProfile({
    name: 'Persisted',
    description: 'Saved between sessions',
    config: structuredClone(service.getProfile('growth-research').config),
  })
  service.setDefaultProfile(created.id)
  service.setActiveProfile(created.id)
  const serialized = JSON.parse(storage.getItem('marketpilot.stock-analysis-profiles.v1'))
  serialized.schemaVersion = 0
  storage.setItem('marketpilot.stock-analysis-profiles.v1', JSON.stringify(serialized))

  const restored = createStockAnalysisProfileService(storage)
  restored.load()
  assert.equal(restored.getProfile(created.id).name, 'Persisted')
  assert.equal(restored.getDefaultProfile().id, created.id)
  assert.equal(restored.getActiveProfile().id, created.id)
  assert.equal(JSON.parse(storage.getItem('marketpilot.stock-analysis-profiles.v1')).schemaVersion, 1)
})

test('corrupt profiles are discarded while valid profiles and Standard survive', () => {
  const { service, storage } = createService()
  const created = service.createProfile({
    name: 'Keep Me',
    description: '',
    config: structuredClone(service.getProfile('standard').config),
  })
  const saved = JSON.parse(storage.getItem('marketpilot.stock-analysis-profiles.v1'))
  saved.profiles.push({ id: 'broken', name: 'Broken', config: { sections: ['not-a-section'] } })
  saved.activeProfileId = 'broken'
  storage.setItem('marketpilot.stock-analysis-profiles.v1', JSON.stringify(saved))

  const recovered = createStockAnalysisProfileService(storage)
  recovered.load()
  assert.equal(recovered.getProfile(created.id).name, 'Keep Me')
  assert.equal(recovered.getProfile('standard').name, 'Standard')
  assert.equal(recovered.getActiveProfile().id, 'standard')
  assert.equal(recovered.getProfile('broken'), null)
})

test('built-in profiles reset and restore operations preserve custom profiles', () => {
  const { service } = createService()
  const standard = service.getProfile('standard')
  service.updateProfile({ ...standard, config: { ...standard.config, chart: { ...standard.config.chart, range: '5Y' } } })
  assert.equal(service.getProfile('standard').config.chart.range, '5Y')
  assert.equal(service.resetBuiltInProfile('standard').config.chart.range, '1M')
  const custom = service.createProfile({
    name: 'Custom',
    description: '',
    config: structuredClone(service.getProfile('standard').config),
  })
  service.updateProfile({ ...service.getProfile('technical-analysis'), config: { ...service.getProfile('technical-analysis').config, chart: { ...service.getProfile('technical-analysis').config.chart, range: '5Y' } } })
  service.restoreBuiltInProfiles()
  assert.equal(service.getProfile('technical-analysis').config.chart.range, '1Y')
  assert.equal(service.getProfile(custom.id).name, 'Custom')
  service.setActiveProfile(custom.id)
  service.restoreStandardProfile()
  assert.equal(service.getActiveProfile().id, 'standard')
  assert.equal(service.getDefaultProfile().id, 'standard')
})

test('new presentation defaults merge safely into old profile configs', () => {
  const { service, storage } = createService()
  service.setActiveProfile('standard')
  const saved = JSON.parse(storage.getItem('marketpilot.stock-analysis-profiles.v1'))
  const standard = saved.profiles.find((profile) => profile.id === 'standard')
  delete standard.config.periods
  delete standard.config.technical
  delete standard.config.transparency
  delete standard.config.annualHistoryLength
  storage.setItem('marketpilot.stock-analysis-profiles.v1', JSON.stringify(saved))
  const restored = createStockAnalysisProfileService(storage)
  restored.load()
  const config = restored.getProfile('standard').config
  assert.equal(config.annualHistoryLength, 10)
  assert.equal(config.periods.growthPeriod, 'Latest FY')
  assert.equal(config.technical.sma50, true)
  assert.equal(config.transparency.showSources, true)
})

test('failed profile persistence is reported and does not change the in-memory profile state', () => {
  const { service, storage } = createService()
  const before = {
    profiles: service.getProfiles(),
    defaultProfile: service.getDefaultProfile(),
    activeProfile: service.getActiveProfile(),
  }
  storage.failWrites = true
  assert.throws(() => service.setDefaultProfile('growth-research'), /Unable to save Stock Analysis profiles/)
  assert.deepEqual({
    profiles: service.getProfiles(),
    defaultProfile: service.getDefaultProfile(),
    activeProfile: service.getActiveProfile(),
  }, before)
})
