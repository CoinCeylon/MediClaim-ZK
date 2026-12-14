# 🛡️ MediClaim ZK

**Privacy-Preserving Cashless Healthcare Insurance on Midnight & Cardano**  
*Built by **Team Node Zero (University of Kelaniya)***

![Status](https://img.shields.io/badge/Status-Hackathon%20MVP-emerald)
![Privacy](https://img.shields.io/badge/Privacy-Midnight%20ZK-indigo)
![Settlement](https://img.shields.io/badge/Settlement-Cardano%20Preprod-blue)
![Stack](https://img.shields.io/badge/Frontend-React%2019%20%7C%20TypeScript%207%20%7C%20Vite%208-slate)

---

## 📌 Problem Statement

Traditional health insurance claim workflows suffer from three critical bottlenecks:
1. **Medical Privacy Leaks:** Insurers require full access to sensitive patient diagnoses and medical records to approve claims.
2. **Slow Settlements:** Manual verification and paperwork delay hospital payouts by days or weeks.
3. **Fraud & Audit Gaps:** Paper-based or siloed digital bills are vulnerable to tampering and lack a transparent, verifiable audit trail.

## 💡 Our Solution

**MediClaim ZK** introduces a **Hybrid Blockchain Architecture** that separates *private medical verification* from *public financial settlement*:

* **Midnight Network (Privacy Layer):** Generates cryptographic Zero-Knowledge (ZK) verification commitments/proofs via the Midnight Compact circuit (`contracts/midnight/claim_verifier.compact`), Midnight.js `6.0.0`, Lace DApp Connector v4, and Proof Server (`midnightntwrk/proof-server:9.0.2`, with Express bridge fallback when offline) **without exposing sensitive patient diagnoses or records on-chain**.
* **Cardano Blockchain (Settlement Layer):** Executes fast, transparent on-chain payouts via **Mesh SDK + Lace Wallet** on Cardano Preprod (backed by Aiken Plutus V3 validators `claim_escrow` and `policy_nft`) and records the immutable **Claim ID + ZK Proof Hash + Nullifier** in transaction metadata (`label 674`) for public auditability on CardanoScan.

---

## 🏗️ Hybrid System Architecture

```mermaid
flowchart LR
    A[Hospital / Patient UI] -->|1. Hash Doc & Submit Claim| B[Express 5 API Bridge :3001]
    B -->|2. Check Nullifier, Consent & Proof Server :6300| C[Midnight Proof Server]
    C -->|3. ZK Proof Commitment| D{Policy Valid?}
    D -->|Yes: Verification Hash + Nullifier| E[Cardano Preprod Settlement]
    E -->|4. Sign via Lace Wallet + Mesh SDK| F[Hospital Payout + Metadata 674]
    F -->|5. Public Audit| G[CardanoScan & Role Portals]
    B -->|6. Track Status| H[Claims Dashboard]
```

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Runtime & Package Manager** | `fnm` (Node `24.22.3`), `pnpm` (`12.16.1` workspaces) | Reproducible Node.js version & workspace dependency management |
| **Frontend SPA** | React 19.3, TypeScript 7.0, Vite 8.4, React Router DOM 7.18 | Fast, type-safe Single Page Application (`web/`) |
| **UI & Styling** | Tailwind CSS v4.3 (`@tailwindcss/vite`, `tw-animate-css`), Radix UI (`Label`, `Select`, `Slot`), Lucide Icons 1.x, `clsx`, `tailwind-merge`, `class-variance-authority` | Accessible healthcare UI primitives and responsive layout |
| **Backend API Bridge** | Node.js, Express 5.3 (`backend/{app,store,server}.cjs`), `cors`, `dotenv` | Local REST bridge (`:3001`) with JSON persistence, auth sessions, nullifiers, and audit logs |
| **Privacy Layer (Midnight)** | `@midnightntwrk/dapp-connector-api` (v4.1), `@midnightntwrk/midnight-js-contracts` (`6.0.0`), `@midnightntwrk/compact-js` (`6.1.0`), Midnight Compact (`contracts/midnight/claim_verifier.compact`, `compactc 0.37.0`, runtime `0.22.0`), Midnight Proof Server (`midnightntwrk/proof-server:9.0.2` via WSL2 Docker Compose), Pino 10, `buffer` / `vite-plugin-node-polyfills` / `vite-plugin-wasm` | Private witness ZK circuit (`verifyClaim`), Midnight Lace wallet connection, client-side ZK proving, and on-chain Midnight submission |
| **Settlement Layer (Cardano)** | Cardano Preprod Testnet, Aiken (`v1.1.24`, Plutus V3 `claim_escrow` & `policy_nft`), Mesh SDK (`@meshsdk/core`), Lace Wallet | Plutus V3 escrow & CIP-68 policy state validators, browser transaction building, and `label 674` metadata settlement |
| **Audit Explorer** | CardanoScan (Preprod) | Public verification of payouts & on-chain metadata |
| **Testing & Linting** | `vitest`, `oxlint`, Prettier | Automated API/unit testing, fast linting, and formatting |

---

## 🚀 Local Setup Guide (After Cloning)

### Prerequisites
* **Git**
* **`fnm`** (Fast Node Manager) — reads `.node-version` (`24.22.3`)
* **`pnpm`** (v12+) — strictly required (`npm` / `yarn` are not supported)
* **Lace Wallet** browser extension switched to **Cardano Preprod Testnet** with test ADA (`tADA`) from the [Cardano Testnet Faucet](https://docs.cardano.org/cardano-testnets/tools/faucet) *(needed only for live wallet signing)*
* *(Optional)* **Docker via WSL2 Ubuntu** (`wsl -d Ubuntu -- docker compose`) to run the Midnight Proof Server container locally (do not use Windows-only `docker.exe`)
* *(Optional)* **`aikup` / `aiken`** (`v1.1.24`) and Midnight **`compact`** (`0.5.3` / `compactc 0.37.0`) if you want to modify and recompile smart contracts

---

### Option A: Development Mode

1. **Clone the repository and activate Node `24.22.3`:**
   ```bash
   git clone <your-repo-url>
   cd MediClaim-ZK
   fnm use
   ```
   *(If Node `24.22.3` is not yet installed locally, run `fnm install 24.22.3 && fnm use`.)*

2. **Install workspace dependencies:**
   ```bash
   pnpm install
   ```

3. **Configure environment variables:**
   Copy `web/.env.example` to `web/.env` (and optionally `backend/.env.example` to `backend/.env` if customizing `PORT` or `PROOF_SERVER_URL`):
   ```bash
   # PowerShell:
   Copy-Item web/.env.example web/.env
   Copy-Item backend/.env.example backend/.env
   # macOS / Linux / WSL:
   cp web/.env.example web/.env
   cp backend/.env.example backend/.env
   ```
   Default values work out of the box (`VITE_API_URL=http://localhost:3001`, `VITE_NETWORK_ID=preprod`, `VITE_PROOF_SERVER_URL=http://localhost:6300`, `PORT=3001`). Optionally set `VITE_MIDNIGHT_CONTRACT_ADDRESS` or deploy `claim_verifier` from `/portals?role=insurer`.

4. *(Optional)* **Start the Midnight Proof Server via WSL2 Docker (`http://localhost:6300`):**
   ```bash
   pnpm proof-server:up
   ```
   *(If skipped, the Express bridge automatically runs in `simulated-fallback` mode.)*

5. **Start the Express 5 API Bridge (`http://localhost:3001`):**
   ```bash
   pnpm dev:backend
   ```

6. **In a second terminal, start the Vite frontend dev server (`http://localhost:5173`):**
   ```bash
   fnm use
   pnpm dev:ui
   ```

7. Open `http://localhost:5173` in your browser. Use `/wallet` to connect Lace or generate a demo wallet, `/verify` to hash a document and submit a claim, `/dashboard` to inspect claims and check tamper-evidence, and `/portals` for Insurer, Hospital, Patient Consent, and Public Auditor views.

---

### Option B: Production Build & Local Preview

1. **Ensure dependencies and environment variables are ready:**
   ```bash
   fnm use
   pnpm install
   ```
   *(Optional: update `VITE_API_URL` in `web/.env` if hosting the Express API bridge at a non-localhost origin.)*

2. **Run full verification (TypeScript, `oxlint`, Vitest, and Vite production bundle):**
   ```bash
   pnpm check
   ```
   Or build directly without running tests:
   ```bash
   pnpm build
   ```
   This outputs the production static bundle to `web/dist/`.

3. *(Optional)* **Compile Smart Contracts from source:**
   ```bash
   pnpm contracts:cardano:check    # Run Aiken typecheck & 8 Plutus V3 tests
   pnpm contracts:cardano:build    # Regenerate contracts/cardano/plutus.json
   pnpm contracts:midnight:build   # Recompile contracts/midnight/claim_verifier.compact via WSL2
   ```

4. **Run the production backend and preview the built frontend:**
   - Terminal 1 (API bridge on `:3001`):
     ```bash
     pnpm dev:backend
     ```
   - Terminal 2 (serve `web/dist/`):
     ```bash
     pnpm preview
     ```
   For production hosting, deploy `web/dist/` to any static host/CDN (with SPA fallback routing to `index.html`) and host `backend/server.cjs` behind Node.js (`PORT=3001`).

---

### Quick Command Reference

```bash
pnpm typecheck                  # TypeScript check (app + node/tests)
pnpm lint                       # Run oxlint across UI, backend, and tests
pnpm test                       # Run Vitest unit & Express API integration tests
pnpm build                      # Typecheck + Vite production build
pnpm check                      # Run typecheck, lint, test, and build
pnpm contracts:cardano:check    # Run Aiken typecheck & Plutus V3 unit tests
pnpm contracts:cardano:build    # Build contracts/cardano/plutus.json
pnpm contracts:midnight:build   # Compile Midnight Compact ZK circuit via WSL2
pnpm proof-server:up            # Start Midnight Proof Server via WSL2 Docker
pnpm proof-server:down          # Stop Midnight Proof Server via WSL2 Docker
```

---

## 🗺️ MVP Scope vs. Production Roadmap

| Component | Current Implementation | Production Roadmap (Future) |
| :--- | :--- | :--- |
| **Settlement Currency** | Cardano Preprod `tADA` via Mesh SDK | **Cardano Stablecoins (`USDM` / `DJED`)** to eliminate price volatility |
| **Smart Contracts** | Compiled Aiken Plutus V3 (`claim_escrow`, `policy_nft`) + Midnight Compact (`verifyClaim`) + Midnight.js `6.0.0` live proving/submission + Express bridge fallback | Full Cardano on-chain UTxO locking/unlocking & production Midnight indexer/custody infrastructure |
| **Access Control** | Lace wallet / 64-hex seed session auth (`/api/auth/*`) | **Wallet-Based RBAC** with verified hospital & insurer DIDs |
| **Patient Experience** | Web consent manager (`/portals?role=patient`) | Dedicated **Patient Consent Mobile App** for one-click data sharing |
| **Fraud Prevention** | SHA-256 document hashing + deterministic spent nullifiers | Hospital **EMR Integration** & on-chain Midnight nullifier verification |

---

## 👥 Team

Built with ❤️ by **Team Node Zero**.

- University: University of Kelaniya, Sri Lanka.
- Members:
  - [@kalpakavindu](https://github.com/kalpakavindu)
  - [@vajiranga](https://github.com/vajiranga)
  - [@Dhanushi-tech](https://github.com/Dhanushi-tech)
  - [@MelkaFernando](https://github.com/MelkaFernando)
- Video Demo: [GoogleDrive](https://drive.google.com/file/d/12RIwiCuM-E3KF53V8TfzrMkkUjPIAKAk/view?usp=drivesdk)
