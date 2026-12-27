# 🏥 Medical Assistant

> An AI-powered health and medication assistant that converts medicine strips, boxes, and lab reports into clear, plain-language guidance with expiry-risk evaluation, bilingual support, medication reminders, and interactive health chat.

---

## ✨ Features

- 📸 **Scan & Vision Analysis**: Upload or capture images of medicine strips, packaging, or lab reports for analysis and understanding.
- ⏳ **Expiry Risk Assessment**: Automatic expiry detection categorized into clear risk levels:
  - 🔴 **Danger**: Expired or expiring within 7 days
  - 🟡 **Use Soon**: Expiring within 8–15 days
  - 🟢 **Safe**: Valid for >15 days
- 🌐 **Bilingual Results (English & Hindi)**: Seamless toggle for all analysis results, dosage instructions, usage notes, and health advice.
- 💬 **AI Health Assistant**: Interactive AI chat for general health guidance, symptom queries, and home-care suggestions with safety disclaimers.
- 🔔 **Medication Reminders**: Automated frequency extraction (once/twice/thrice daily) with upcoming dosage tracking.
- 🔒 **Privacy by Design**: All scanned images and medical records remain strictly in browser session memory—no medical images are stored on external databases.

---

## 🛠️ Tech Stack

### **Frontend**
- **Framework**: React.js with TypeScript & Vite
- **UI Components & Styling**: Tailwind CSS, Lucide Icons, Shadcn UI (`components.json`)
- **State Management & Validation**: Zod (`api-zod`), React Hooks

### **Backend & API**
- **Server**: Node.js / Express API Server (`api-server`)
- **AI Models**: Interleaved Google Gemini & Anthropic Claude fallback chain (`gemini-3.8-flash` → `claude-sonnet-5-6` → `gemini-3.5-flash-lite` → `claude-haiku-5-5`, 15 s timeout per model)
- **API Specs**: API Client with Zod validation (`api-client-react`)

---

## 📂 Project Structure

```text
Medical_Assistant/
├── api/                  # Vercel serverless API entry point (index.ts)
├── backend/              # Express/Node backend service
│   ├── src/              # API routes, AI fallback chain & server entry
│   ├── .env.example      # Backend environment variable template
│   ├── build.mjs         # Backend esbuild script
│   ├── tsconfig.json     # Backend TypeScript config
│   └── package.json      # Backend dependencies & scripts
├── frontend/             # React + Vite frontend application
│   ├── public/           # Static assets, PWA manifest, icons & service worker
│   ├── src/
│   │   ├── components/   # Reusable UI components
│   │   ├── hooks/        # Custom React hooks
│   │   ├── lib/          # Utilities & helpers
│   │   ├── pages/        # App routes/views
│   │   ├── test/         # Vitest unit tests
│   │   └── App.tsx       # Main application component
│   ├── vercel.json       # Vercel deployment configuration
│   ├── vite.config.ts    # Vite build configuration
│   ├── vitest.config.ts  # Vitest test configuration
│   ├── tsconfig.json     # Frontend TypeScript config
│   └── package.json      # Frontend dependencies & scripts
├── lib/                  # Shared workspace packages (api-client-react, api-zod, api-spec)
├── .env.example          # Root environment variable template
├── render.yaml           # Render deployment configuration
├── tsconfig.base.json    # Base TypeScript config
├── tsconfig.json         # Root TypeScript project references
└── package.json          # Root workspaces & scripts
```
---

## 👤 Author

**Ashutosh Gupta**
B.Tech Computer Science Engineering, GL Bajaj Group of Institutions, Mathura 

- Connect with me on LinkedIn: https://www.linkedin.com/in/ashutosh-gupta-910148381

---
