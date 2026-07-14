# GrowEasy - AI-Powered CSV CRM Lead Importer

An intelligent, premium AI-powered CSV Importer that allows users to upload custom CSV lead lists with arbitrary layouts and structures, preview the parsed data, and confirm import to automatically map, clean, and validate leads into the **GrowEasy CRM format** using Gemini AI.

---

## 🚀 Features

- **Any CSV Format Supported**: Intelligently maps arbitrary column names (e.g., "Phone", "Cell", "Contact" to standard fields) using Google Gemini 2.5 Flash.
- **Interactive Drag & Drop**: Visual drop-zone for files with error validation.
- **Self-contained Sample CSV Downloads**: Standard and messy mock CSV data templates generated directly in the browser for easy evaluation.
- **Client-Side Raw Preview Table**: Displays data prior to AI processing, supporting horizontal scrolling, vertical scrolling, and sticky headers.
- **Batch Processing Flow**: Divides large CSV files into batches of 15 records to manage model tokens and rate limits efficiently.
- **Incremental Lead Parsing**: Renders leads in the dashboard incrementally as soon as each batch completes.
- **Exponential Backoff Retry**: Automatically retries failed batches (e.g., due to rate limits or network issues) up to 3 times with progressive delays.
- **Detailed Import Statistics**: Shows total rows, successfully imported leads, skipped leads, and processing batches count.
- **Premium Dark Mode Toggle**: Responsive toggle in the top-right corner with persistent local storage theme preferences.
- **Notes Detail Drawer**: Sleek pop-up drawer to inspect full CRM notes and additional descriptions without cluttering the main table.

---

## 🛠️ Tech Stack

- **Frontend**: Next.js 16 (App Router), TypeScript, Tailwind CSS v4, Lucide React
- **Backend**: Node.js, Express, Multer, CSV-Parser, Google Generative AI SDK (`@google/generative-ai`)
- **AI Model**: Google Gemini 2.5 Flash

---

## ⚙️ Setup & Running Locally

Ensure you have [Node.js (v18+)](https://nodejs.org/) installed.

### 1. Backend Setup
1. Navigate to the `backend/` directory:
   ```bash
   cd backend
   ```
2. Install the backend dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file in the `backend/` directory:
   ```env
   PORT=5000
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
4. Start the server:
   ```bash
   node src/app.js
   ```
   The backend should start and listen on port `5000`.

### 2. Frontend Setup
1. Navigate to the `frontend/` directory (open a new terminal tab):
   ```bash
   cd frontend
   ```
2. Install the frontend dependencies:
   ```bash
   npm install
   ```
3. Start the Next.js development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser. The frontend next-config includes an API proxy rewrite to route `/api/*` requests directly to the backend.

---

## 📋 Mapped CRM Fields & Rules

The AI maps and normalizes data according to the following GrowEasy CRM requirements:

| Field Name | Description | Rules / Normalizations |
| :--- | :--- | :--- |
| `created_at` | Lead creation date | Automatically parsed into standard ISO format. Defaults to current date if missing. |
| `name` | Lead full name | Extracted from any name field or combined columns. |
| `email` | Primary email | Uses first email found. Extra emails are appended to `crm_note`. |
| `country_code` | Dial code | Cleaned and isolated dial prefix (e.g., `+91`, `+1`). |
| `mobile_without_country_code` | Mobile number | Cleaned mobile number without country prefix. Extra numbers are appended to `crm_note`. |
| `company` | Company name | Mapped from employer/company fields. |
| `city` / `state` / `country` | Location fields | Parsed and grouped by region. |
| `lead_owner` | Representative | Assigned lead owner. |
| `crm_status` | Status | Normalized to exact enum: `GOOD_LEAD_FOLLOW_UP`, `DID_NOT_CONNECT`, `BAD_LEAD`, or `SALE_DONE`. |
| `data_source` | Lead source | Normalized to exact enum: `leads_on_demand`, `meridian_tower`, `eden_park`, `varah_swamy`, or `sarjapur_plots`. Leaves blank if unmatched. |
| `crm_note` | Remarks / Notes | Stores remarks, follow-up comments, extra phone numbers, and extra emails. |
| `possession_time` | Possession timeline | Extracted property possession comments. |
| `description` | Additional description | Detailed lead comments. |

### Strict Skipping & Validation
- **Invalid Records**: If a record contains **neither** an email address nor a mobile number, it is skipped during post-processing.
- **CSV Line breaks**: Returns clean single-row records. Line breaks within text fields are escaped to `\n` to prevent breaking CSV outputs.
