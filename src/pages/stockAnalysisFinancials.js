import { marketDataService } from '../services/marketData/marketDataService.js'

export async function loadStockAnalysisFinancials(symbol, service = marketDataService) {
  const [annualResult, quarterlyResult] = await Promise.allSettled([
    service.getFinancials(symbol, 'annual'),
    service.getFinancials(symbol, 'quarterly'),
  ])
  return {
    annualFinancials: annualResult.status === 'fulfilled' ? annualResult.value : null,
    quarterlyFinancials: quarterlyResult.status === 'fulfilled' ? quarterlyResult.value : null,
    annualError: annualResult.status === 'rejected' ? annualResult.reason : null,
    quarterlyError: quarterlyResult.status === 'rejected' ? quarterlyResult.reason : null,
  }
}

export async function loadStockAnalysisData(symbol, service = marketDataService, profileConfig = null) {
  const sections = new Set(profileConfig?.sections ?? [
    'chart', 'snapshot', 'fundamentals', 'financials', 'technicals', 'company', 'earnings', 'news', 'factors',
  ])
  const needsFinancials = ['financials', 'fundamentals', 'snapshot', 'factors'].some((section) => sections.has(section))
  const results = await Promise.allSettled([
    service.getQuote(symbol),
    service.getCompanyProfile(symbol),
    service.getFundamentals(symbol),
    service.getEarnings(symbol),
    typeof service.getAnalystData === 'function' ? service.getAnalystData(symbol) : Promise.resolve(null),
    needsFinancials ? loadStockAnalysisFinancials(symbol, service) : Promise.resolve(null),
    sections.has('news') ? service.getNews(symbol) : Promise.resolve(null),
    service.getMarketStatus(),
  ])
  const [quoteResult, profileResult, fundamentalsResult, earningsResult, analystResult, financialsResult, newsResult, marketResult] = results
  const quoteError = quoteResult.status === 'rejected' ? quoteResult.reason : null
  if (quoteError) return { error: quoteError }

  const financials = financialsResult.status === 'fulfilled' ? financialsResult.value : null
  return {
    data: {
      quote: quoteResult.value,
      profile: profileResult.status === 'fulfilled' ? profileResult.value : null,
      fundamentals: fundamentalsResult.status === 'fulfilled' ? fundamentalsResult.value : null,
      earnings: earningsResult.status === 'fulfilled' ? earningsResult.value : null,
      analyst: analystResult.status === 'fulfilled' ? analystResult.value : null,
      annualFinancials: financials?.annualFinancials ?? null,
      quarterlyFinancials: financials?.quarterlyFinancials ?? null,
      financials: financials?.annualFinancials ?? null,
      news: newsResult.status === 'fulfilled' ? newsResult.value : null,
      marketStatus: marketResult.status === 'fulfilled' ? marketResult.value : null,
      errors: {
        profile: profileResult.status === 'rejected' ? profileResult.reason : null,
        fundamentals: fundamentalsResult.status === 'rejected' ? fundamentalsResult.reason : null,
        earnings: earningsResult.status === 'rejected' ? earningsResult.reason : null,
        analyst: analystResult.status === 'rejected' ? analystResult.reason : null,
        annualFinancials: financials?.annualError
          ?? (financialsResult.status === 'rejected' ? financialsResult.reason : null),
        quarterlyFinancials: financials?.quarterlyError
          ?? (financialsResult.status === 'rejected' ? financialsResult.reason : null),
        financials: financials?.annualError
          ?? (financialsResult.status === 'rejected' ? financialsResult.reason : null),
        news: newsResult.status === 'rejected' ? newsResult.reason : null,
        marketStatus: marketResult.status === 'rejected' ? marketResult.reason : null,
      },
    },
  }
}

export function createStockAnalysisRequestGuard(onResolve) {
  let active = true
  return {
    resolve(result) {
      if (active) onResolve(result)
    },
    cancel() {
      active = false
    },
  }
}

export function getVisibleStockAnalysisSections(sectionOrder = [], enabledSections = new Set()) {
  const seen = new Set()
  return sectionOrder.filter((section) => {
    if (!enabledSections.has(section) || seen.has(section)) return false
    seen.add(section)
    return true
  })
}
