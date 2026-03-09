# QuoteLens — Procurement Intelligence Hub

AI-powered supplier quote comparison with landed cost analysis, fuzzy MPN matching, and professional Excel export.

## Quick Start

### 1. Install Node.js (required — not yet installed)

Download and install **Node.js LTS v22** from: https://nodejs.org/

Verify installation:
```bash
node --version   # should show v22.x.x
npm --version    # should show 10.x.x
```

### 2. Install dependencies

```bash
cd C:\Users\danny\projects\QuoteLens
npm install
```

### 3. Configure API keys

Edit `.env.local` and replace the placeholder values:

```env
ANTHROPIC_API_KEY=sk-ant-YOUR_ACTUAL_KEY
NEXAR_CLIENT_ID=YOUR_NEXAR_CLIENT_ID
NEXAR_CLIENT_SECRET=YOUR_NEXAR_CLIENT_SECRET
```

- **Anthropic key**: https://console.anthropic.com/settings/keys
- **Nexar credentials**: https://nexar.com/api (OAuth2 Client ID + Secret)

### 4. Run the app

```bash
npm run dev
```

Open http://localhost:3000 — it will redirect to the Dashboard.

---

## Workflow

### Step 1: Import your parts list
1. Go to **Parts List** → click **Import xlsx**
2. Upload your existing `C:\Users\danny\Quotes\master.xlsx`
3. The app auto-detects MPN, MFG, Quantity columns

### Step 2: Import supplier quotes
1. Go to **Import Quote**
2. Enter the supplier name (or let AI detect it)
3. **Paste** the email body / quote text, or **upload** a .txt / .csv / .eml file
4. Claude AI extracts all line items automatically
5. Review the extraction preview — edit any fields, mark rows to skip
6. Click **Save X Quotes** to commit

### Step 3: View the dashboard
- See the 3 best-landed-cost quotes from **unique suppliers** per part
- Toggle **Show Market Intel** for Nexar reference prices and global stock
- Use sidebar filters for Condition, Lead Time, Cost Range
- Click any row to expand and see all quotes

### Step 4: Export
- Click **Export Excel** for a full audit spreadsheet
- Row 1: Supplier names merged across 6 columns
- Row 2: Sub-headers (Unit Price, Landed Cost, Condition, Date Code, Lead Time, Comments)
- All quotes and sub-options included

### Step 5: Configure
- Go to **Settings** to set default Duty %, shipping costs, DHL pricelist

---

## Architecture

| Layer | Tech | Purpose |
|-------|------|---------|
| Framework | Next.js 15 (App Router) | SSR pages + API routes |
| Storage | Dexie.js (IndexedDB) | Local-first, private, instant |
| AI | Vercel AI SDK + Claude Sonnet | Quote extraction |
| Matching | fuse.js | Fuzzy MPN matching |
| Export | xlsx | Excel workbook generation (client-side) |
| Market Intel | Nexar/Octopart API | Reference prices + global stock |
| Styling | Tailwind CSS v4 | Utility-first CSS |

## Landed Cost Formula

```
Landed Cost = Unit Price (USD) + (Total Shipping / Qty) + (Unit Price × Duty %)
```

- **Unit Price USD**: Original price converted using static exchange rates
- **Shipping**: From DHL pricelist (weight × zone) or global default
- **Duty**: Global default % from Settings, applied per-unit

## Data Storage

All data is stored in **your browser's IndexedDB** (no server, no cloud). Data is private and stays on your machine. Export to Excel regularly as your backup.

To clear all data: Settings → Reset all data.
