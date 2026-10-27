/** Display estimates only. Saved quote amounts and currencies remain authoritative. */
export const displayExchangeRate = {
  base: 'EUR', quote: 'USD', rate: 1.1188, date: '2026-10-26',
  source: 'European Central Bank',
  url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html',
} as const;
export function convertedQuoteAmount(amount: number, currency: string) {
  if (!Number.isFinite(amount) || amount < 0 || !['EUR', 'USD'].includes(currency)) return null;
  return Math.round((currency === 'EUR' ? amount * displayExchangeRate.rate : amount / displayExchangeRate.rate) * 100) / 100;
}
export function quoteMoney(amount: number, currency: string) {
  const format = (value: number, code: string) => new Intl.NumberFormat('en-IE', {style: 'currency', currency: code, minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2}).format(value);
  const primary = format(amount, currency) + ' ' + currency, converted = convertedQuoteAmount(amount, currency);
  return primary + (converted === null ? '' : ' · ≈ ' + format(converted, currency === 'EUR' ? 'USD' : 'EUR') + ' ' + (currency === 'EUR' ? 'USD' : 'EUR'));
}
export const displayExchangeNote = `USD/EUR estimates use the ECB reference rate from ${displayExchangeRate.date}: €1 = US$${displayExchangeRate.rate}. The original quote currency applies; conversion is indicative. Provider fees, usage, hardware and tax treatment are confirmed separately.`;
