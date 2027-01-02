const GLOW: Record<string, string> = {
  BTC: '#F7931A',
  ETH: '#8C9EFF',
  XMR: '#FF6A00',
  LTC: '#B8C4CE',
  BCH: '#0AC18E',
  DOGE: '#C2A633',
  SOL: '#14F195',
  AVAX: '#E84142',
  ATOM: '#6F7390',
  BNB: '#F3BA2F',
  RUNE: '#33FF99',
  CACAO: '#6C4CFF',
  DASH: '#008CE7',
  ZEC: '#F4B728',
  XRP: '#23292F',
  TRX: '#FF060A',
  ADA: '#3CC8C8',
  DOT: '#E6007A',
  NEAR: '#00C08B',
  POL: '#8247E5',
  MATIC: '#8247E5',
  ARB: '#28A0F0',
  OP: '#FF0420',
  BASE: '#0052FF',
  ZANO: '#1E88E5'
}

export function coinGlow(ticker?: string, chain?: string): string {
  const key = (ticker || chain || '').toUpperCase()
  return GLOW[key] || GLOW[(chain || '').toUpperCase()] || '#FF6600'
}
