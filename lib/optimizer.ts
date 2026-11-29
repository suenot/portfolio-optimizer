// Portfolio Optimizer — types, constants, and helpers

export interface OptResult {
  weights: number[];   // 0-100 per asset, parallel to input
  ret: number;         // annualized return
  vol: number;         // annualized volatility
  sharpe: number | null;
  sortino: number | null;
  maxDD: number;       // max drawdown (positive fraction)
  backend?: "rust" | "typescript" | "analytical" | "simulated";
  elapsedMs?: number;
}

export type { Method } from "./optimization-data";

// Known asset metadata (colors + display names)
export const ASSET_UNIVERSE: Record<string, { name: string; color: string }> = {
  BTC:     { name: "Bitcoin",       color: "#F7931A" },
  BTCUSDT: { name: "Bitcoin/USDT",  color: "#F7931A" },
  ETH:     { name: "Ethereum",      color: "#627EEA" },
  ETHUSDT: { name: "Ethereum/USDT", color: "#627EEA" },
  AAPL:    { name: "Apple Inc.",     color: "#888888" },
  GLD:     { name: "Gold ETF",       color: "#FFD700" },
  SPY:     { name: "S&P 500 ETF",    color: "#00C49F" },
  NVDA:    { name: "NVIDIA",         color: "#76B900" },
  SOL:     { name: "Solana",         color: "#9945FF" },
  SOLUSDT: { name: "Solana/USDT",    color: "#9945FF" },
  MSFT:    { name: "Microsoft",      color: "#00A4EF" },
  TSLA:    { name: "Tesla",          color: "#CC0000" },
  AGG:     { name: "Bond ETF",       color: "#8884d8" },
  BNBUSDT: { name: "BNB/USDT",       color: "#F3BA2F" },
  XRPUSDT: { name: "XRP/USDT",       color: "#346AA9" },
  ADAUSDT: { name: "ADA/USDT",       color: "#0033AD" },
  DOGEUSDT:{ name: "DOGE/USDT",      color: "#C2A633" },
  DOTUSDT: { name: "DOT/USDT",       color: "#E6007A" },
  LTCUSDT: { name: "LTC/USDT",       color: "#345D9D" },
  LINKUSDT:{ name: "LINK/USDT",      color: "#2A5ADA" },
  ZECUSDT:    { name: "Zcash/USDT",       color: "#F4B728" },
  XAUTUSDT:   { name: "Tether Gold/USDT", color: "#B8860B" },
  RATSUSDT:   { name: "Rats/USDT",        color: "#8B5CF6" },
  "1000RATSUSDT": { name: "Rats/USDT (1000x)", color: "#8B5CF6" },
  FLOWUSDT:   { name: "Flow/USDT",        color: "#00EF8B" },
  KAVAUSDT:   { name: "Kava/USDT",        color: "#FF433D" },
  LINEAUSDT:  { name: "Linea/USDT",       color: "#61C3FF" },
};

export const PALETTE = [
  "#6366f1", "#22d3ee", "#f59e0b", "#10b981", "#f43f5e",
  "#a855f7", "#14b8a6", "#fb923c", "#84cc16", "#06b6d4",
  "#ec4899", "#64748b", "#ef4444", "#8b5cf6", "#0ea5e9",
];

export function getAssetColor(ticker: string, idx: number): string {
  return ASSET_UNIVERSE[ticker]?.color ?? PALETTE[idx % PALETTE.length];
}

export function getAssetName(ticker: string): string {
  return ASSET_UNIVERSE[ticker]?.name ?? ticker;
}
