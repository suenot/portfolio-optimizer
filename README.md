This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Optimizer evaluation contract (source-only hardening)

The existing Rust algorithms remain the only optimization backend; no TypeScript HRP fallback is used when a requested method fails. The web benchmark requires one valid result per canonical method, with complete finite long-only weights summing to one. Invalid or unavailable results return an error instead of substituted allocations.

The web UI aligns all selected assets on a common consecutive UTC-day axis, rejects missing assets, invalid closes, duplicate dates and gaps, excludes today's UTC day, and submits both aligned prices and dates. Legacy numeric arrays are accepted only as caller-asserted aligned daily crypto data (not verified dates). The returned evaluation metadata states the interval, observation count, annualization, risk-free assumption and alignment kind. The upstream warehouse daily-close completeness/provenance still needs independent validation.

Metrics use simple price returns, a constant-weight portfolio rebalanced every observation, 365 daily crypto periods per year, arithmetic annualized mean, sample standard deviation, 5% effective annual risk-free rate converted to daily, downside deviations relative to that daily target, and compounded drawdown. Undefined Sharpe or Sortino is null (N/A). The metrics use the same sample on which weights were fitted, gross of fees/slippage; this is not a backtest or forecast. The UI shows the actual sample range and points for the tested methods instead of a simulated efficient frontier. A real constrained covariance-aware frontier and walk-forward evaluation remain future work. The pipeline method here is its fully invested long-only projection, not cash-preserving CVaR control.

Verification: Node 22, npm ci --ignore-scripts, node --experimental-strip-types --test test/optimization-data.test.mjs, ./node_modules/.bin/tsc --noEmit. No server or production deployment in this change.
