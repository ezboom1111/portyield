# PortYield

**Real-Yield Maritime Trade Finance on Solana** — Busan Blockchain Hackathon 2026 (`Track 01: Busan RWA`)

PortYield is a global-first (non-US / non-KR / non-SG retail) Solana RWA cohort-drop web application connecting global USDC liquidity with **30–90 day USD ship-stores & technical-parts trade receivables** from ocean-going vessels calling at **Busan New Port** (₩1.46T annual ship-stores volume, 24.88M TEU in 2025).

## Core Highlights

- **Target 8.00% Net APY in USDC** (+447 bps over tokenized US Treasuries at 3.53%, zero KRW FX drag because underlying maritime invoices are USD-denominated).
- **Periodic Cohort Drop UX**: Bi-weekly Tuesday 14:00 UTC 48-hour subscription windows (`Markets → Invest → Portfolio`) with **Auto-Rollover (+0.35%p loyalty boost)**, designed around Fill Rate, Active TVL, and Rollover Retention rather than DAU trading noise.
- **5-Layer Public-API Oracle Verification**: Cross-validates vessel arrival/berthing (`Port-MIS 2.0` 44 fields), Korea Customs export/loading permits, Captain-signed delivery receipts, gross-tonnage anomaly bounds, and Solana Attestation Service (`SAS`) duplicate-hash rejection.
- **Exact BigInt Micro-USDC Settlement**: `10^6` integer waterfall arithmetic (`11.50% gross → -1.20% loss reserve → -0.90% ops/FX → -1.40% fee = 8.00% net APY`) verified across **1,514 invariants with 0.000000 USDC conservation error**.
- **Dual-Jurisdiction Compliance Design**: Cayman/BVI regulated offshore SPV for global non-US/non-KR/non-SG retail cohorts + MAS CMS-licensed Singapore VCC for Accredited/Institutional pools (compliant with Singapore MAS FSMA DTSP rules effective 2025-06-30), alongside Korean True Sale factoring and 100% USD FX-bank settlement.

## Routes

| Route | Purpose |
| :--- | :--- |
| `/` | Pure consumer/investor product app (`Markets`, `Invest`, `Portfolio`, EN default + EN/KR toggle, mobile-first PWA) |
| `/sandbox` | Judge & auditor verification console (Port-MIS 5-layer verification presets, BigInt `0.000000` proof, live Solana Devnet RPC + SAS/Token-2022 stack) |
| `/api/store` | Cohort & portfolio state (`GET`, `DELETE` reset) |
| `/api/invest` | Live USDC cohort subscription + SAS US/KR jurisdiction enforcement (`POST`) |
| `/api/portfolio` | Auto-rollover toggle & matured USDC yield claim (`POST`) |
| `/api/sandbox/verify` | 5-layer Port-MIS invoice oracle gate (`POST`) |
| `/api/devnet/status` | Live Solana Devnet RPC slot & Token-2022 / SAS metadata (`GET`) |

## Local Run & Verification

```bash
npm install
npm run verify   # Runs 1,514 BigInt waterfall & Port-MIS invariants
npm run build
npm run start
```

> **Note**: Cohort numbers, vessel schedules, and wallet balances in this MVP are demonstration figures anchored to verified 2025 public statistics (Korea Customs ship-stores CSV `data.go.kr/data/15043354`, MOF 2025 Busan Port throughput `24.88M TEU`, RWA.xyz, ADB). DB Securities and MarinaChain are presented as proposed ecosystem collaboration targets, not existing contracted partners.
