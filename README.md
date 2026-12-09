# PortYield

**Busan Maritime Trade Finance on Solana** — Busan Blockchain Hackathon 2026 (`Track 01: Busan RWA`)

PortYield connects Busan ship-stores and technical-parts SMEs facing 60-day+ USD receivable waits with offshore institutional and professional capital on Solana.

## Fact-Based Two-Stage Structure (V2)

- **Pricing Window (Verified Primary Benchmarks, 2026-12-09)**:
  - Korean policy/bank factoring: `3.5%–6.4%` (KODIT `3.5%±α`, KOSMES `~4%`, SC/Hana USD export bills `5.5%–6.4%`, subject to credit limits and domestic rating rules).
  - Korean private B2B early settlement: `14.6%–18.25%` (`revn.co.kr` `0.04%–0.05%/day`).
  - **Stage 1 LIVE Pool (`INST-01` · Verified Tier Senior Notes)**: Suppliers pay **9.00%/yr** (~1.30% of face per 60 days); Senior institutional investors earn **6.00% Net APY** (`9.00% − 1.20% loss reserve − 0.80% servicing/SPV/FX − 1.00% subordinated platform fee`, vs tokenized US T-bills `3.67%` `+233 bps`, Ondo USDY `3.85%`, Maple syrup `5.0%`).
  - **Stage 2 Preview (`COHORT-04` · Document Tier)**: Opens **only after licensed issuer partnership** (`11.50% − 1.80% reserve − 0.90% ops − 0.80% fee = 8.00% Net APY`, matching Huma Classic `8.0%`).
- **Risk Architecture Anchored to Wrist Ship Supply 2023 Annual Report**:
  - Wrist (world's largest ship chandler) disclosed **32% overdue receivables (`24.4%` 1–90d, `7.6%` >91d, `1.68%` loss allowance)**.
  - PortYield filters out disputes before funding via **Stage-1 Ship Manager Invoice Approval**, **5-layer verification design** (Port-MIS public API + customs loading permit document OCR & D+8 re-check + captain receipt OCR + tonnage bounds + SAS hash registry — simulated in this MVP), **12% junior holdback (dilution only, preserving True Sale)**, **30-day grace period with ISSA 1.5%/mo late interest (default at Day 91)**, and **10% single-obligor cap matched by 10% sponsor first-loss tranche**.
- **Regulatory Boundary**:
  - Offshore note-issuing SPV (Cayman/BVI Reg S private placement, `$100,000` minimum) for non-US professional investors first; Singapore institutional pools via a **MAS CMS-licensed fund manager's VCC sub-fund** (MAS FSMA DTSP compliant); retail access only through licensed issuance partners.
  - Korean suppliers receive 100% USD fiat via designated Korean FX banks (zero cross-border crypto transfer). Domestic STO (effective 2027-02-04) requires permissioned KSD-linked ledgers rather than public Solana; DB Securities is listed strictly as a proposed future institutional collaboration target.

## Routes

| Route | Purpose |
| :--- | :--- |
| `/` | Investor product demo (`Markets`, `Invest`, `Portfolio`, EN default + EN/KR toggle, simulated vessels & demo professional wallet `$500,000 USDC`) |
| `/sandbox` | Judge & auditor verification rule-engine simulation console (5 presets, BigInt Stage 1 & Stage 2 waterfall calculation, live Solana Devnet RPC slot + planned SAS/Token-2022 specification) |
| `/api/store` | Demo cohort & portfolio state (`GET`, `DELETE` reset) |
| `/api/invest` | Demo USDC subscription + simulated jurisdiction block (`0x11`) (`POST`) |
| `/api/portfolio` | Rollover toggle & matured USDC claim (`POST`) |
| `/api/sandbox/verify` | Simulated 6-step invoice verification rule engine (`POST`) |
| `/api/devnet/status` | Live Solana Devnet RPC slot & planned Token-2022 / SAS specs (`GET`) |

## Local Run & Verification

```bash
npm install
npm run verify   # Runs fee-residual BigInt allocation & single-obligor cap tests
npm run build
npm run start
```

> **Disclosure**: All vessels, obligors, invoices, permit numbers, and track-record entries in this web app are simulated hackathon demonstration data. Solana Token-2022 mint and SAS attestations are planned architecture specifications (not yet deployed on Devnet; only the Devnet RPC slot query is live). DB Securities and MarinaChain are proposed collaboration targets, not contracted partners.
