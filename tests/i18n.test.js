import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getLocale, normalizeLocale, setLocale, t } from '../src/i18n.js'

test('locale switches bidirectionally and missing Dutch keys fall back to English', () => {
  assert.equal(normalizeLocale('nl-BE'), 'nl')
  assert.equal(normalizeLocale('en-US'), 'en')
  setLocale('en')
  assert.equal(getLocale(), 'en')
  assert.equal(t('Stock Analysis'), 'Stock Analysis')
  setLocale('nl')
  assert.equal(getLocale(), 'nl')
  assert.equal(t('Stock Analysis'), 'Aandelenanalyse')
  assert.equal(t('Appearance'), 'Weergave')
  assert.equal(t('Dark'), 'Donker')
  assert.equal(t('Density'), 'Dichtheid')
  assert.equal(t('Compact'), 'Compact')
  assert.equal(t('Reset Stock Analysis settings to defaults'), 'Aandelenanalyse-instellingen herstellen')
  assert.equal(t('Currency conversion is coming later. Values remain in their source/reporting currency.'), 'Valutaomrekening komt later. Waarden blijven in hun bron- of rapportagevaluta.')
  assert.equal(t('A key that does not exist'), 'A key that does not exist')
  setLocale('en')
  const settingsLabels = [
    'Default view',
    'Annual history length',
    'Default growth period',
    'Show sources',
    'Show periods',
    'Show quality indicators',
    'Show calculation details',
    'Show unavailable metrics',
    'Reset Stock Analysis settings to defaults',
    'Presentation preferences apply to every ticker.',
    'Financial Health metrics as of',
    'Access Requests',
    'Profile saved.',
    'Show volume',
    'Quarterly summary',
  ]
  for (const label of settingsLabels) assert.equal(t(label), label)
  setLocale('nl')
  assert.equal(t('Default growth period'), 'Standaard groeiperiode')
  assert.equal(t('Show sources'), 'Bronnen weergeven')
  assert.equal(t('Show periods'), 'Periodes weergeven')
  assert.equal(t('Show quality indicators'), 'Kwaliteitsindicatoren weergeven')
  assert.equal(t('Show calculation details'), 'Berekeningsdetails weergeven')
  assert.equal(t('Show unavailable metrics'), 'Niet-beschikbare statistieken weergeven')
  assert.equal(t('Reset Stock Analysis settings to defaults'), 'Aandelenanalyse-instellingen herstellen')
  assert.equal(t('Access Requests'), 'Toegangsverzoeken')
  assert.equal(t('Profile saved.'), 'Profiel opgeslagen.')
  assert.equal(t('Show volume'), 'Volume weergeven')
  assert.equal(t('Quarterly summary'), 'Kwartaaloverzicht')
  setLocale('en')
  for (const label of settingsLabels) assert.equal(t(label), label)
})
