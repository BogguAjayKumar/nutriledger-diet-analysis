# NutriLedger — Daily Diet Tracking & Nutrition Analytics

**NutriLedger** is a full-stack daily diet tracking and nutrition analytics web application. It lets you log every meal effortlessly, auto-categorize food groups and nutritional tags, monitor daily calorie/macro/micronutrient limits with live alerts, and analyze weekly and monthly nutrition trends.

---

## Core Capabilities

### 1. User-First Daily Overview (`Today`)
- **Today's Gains So Far:** Real-time progress across **Calories, Protein, Fat, Carbohydrates, Dietary Fiber, Sugar, Saturated Fat, Sodium, and Water Intake** plus Body Weight check-ins.
- **1-Step Quick Add & Live Gain Preview:** Type a food or meal (`Butter Chicken`, `2 roti`, or `1 plate Idli-Sambar`) and preview the exact `+kcal, +protein, +fat, +carbs, +fiber, +sugar, +sodium` and **Food Outcome** before adding it to today's gains.
- **Custom Food Mix (Plate Builder):** Mix multiple items from your plate (e.g., *Rice + Curry + Curd + Sweets*) or add unlisted custom foods inline, adjust exact portions, see combined gains, and optionally save the mix as a reusable combo.
- **Embedded Weekly & Monthly Analysis:** Scroll directly on the Home screen to inspect 7-day and 30-day daily averages, trend charts, Homemade vs. Eating Out splits, and top calorie contributors.

### 2. Floating `+ Add Meal` Natural-Language Logger
- Accessible from every page and scroll position via the floating **`+ Add Meal`** button.
- Select **approximate meal timing** (`Early Morning ~7 AM`, `Breakfast ~8–10 AM`, `Mid-Morning ~11 AM`, `Lunch ~12–2 PM`, `Evening ~4–6 PM`, `Dinner ~7–10 PM`, `Late Night ~10 PM+`).
- **Describe your meal in a sentence** (e.g., *"I had 2 roti with butter chicken, 1 bowl curd and 1 rasgulla"*). The parser automatically extracts all meal items, quantities, and nutrition and adds them to today's log.

### 3. Comprehensive Food Catalog, Regional Outcomes & Dataset Pipeline
- **153 Curated Everyday & Regional Indian Dishes** spanning **North India, South India, West India, East India, Northeast India, Central India, and Global** cuisines with key ingredients and plain-language **Food Outcomes**.
- **Ingested Datasets (`backend/app/ingest_datasets.py`):**
  - `dataset/indian_foods_nutrition_1014.csv` (**1,014** Indian dishes/recipes)
  - `dataset/packaged_foods_india.csv` (**843** unique branded Indian packaged products)
  - `dataset/IFCT2017.pdf` (**547** NIN Indian Food Composition Tables 2017 raw food entries with proximate fiber, sugars, and sodium)
  - Optional 14 GB Open Food Facts TSV (`en.openfoodfacts.org.products.csv`) streamed into a local **SQLite FTS5** search index (`3,437,528` products) for instant offline lookup.
- **Auto-Calculated Custom Foods:** Enter a custom food's ingredients (e.g., `Milk (410ml), banana(2), peanut butter (1tsp), channa (handful), groundnuts(handful), jaggery`) to automatically compute all nutrients, serving grams, and a generated **Food Outcome**.

### 4. Food Log, Goals & Reports
- **Food Log (`Meal Ledger`):** Filter by date range, meal slot, source (`Homemade`, `Eating Out`, `Packaged`), food group, or search text; duplicate to today, edit, attach meal photos, or export CSV.
- **Daily Goals (`Targets & Budgets`):** Presets (*Maintenance*, *Fat Loss*, *Muscle Gain*, *Low Carb*) and customizable daily limits/goals with policy alerts.
- **Reports (`Analytics & Reports`):** 7D/14D/30D/custom date analytics, nutrient gap insights, top calorie/fat contributors, **CSV export**, and **Print / Save PDF** view.

---

## Tech Stack
- **Backend:** Python 3.12, FastAPI, SQLAlchemy, SQLite (+ SQLite FTS5 for global product search), PyMuPDF (`pymupdf`), HTTPX, Pytest
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons
- **Android Mobile App:** Capacitor 9 (`com.nutriledger.app`) with offline nutrition parser, local storage, and bundled food catalog

---

## Project Structure
```text
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, startup migrations & seed
│   │   ├── database.py          # SQLite engine & session config
│   │   ├── models.py            # SQLAlchemy ORM models
│   │   ├── schemas.py           # Pydantic validation schemas
│   │   ├── seed.py              # Reference food catalog & starter combos
│   │   ├── seed_catalog.py      # 153 curated global & regional Indian foods
│   │   ├── ingest_datasets.py   # CSV, IFCT2017 PDF & OpenFoodFacts FTS5 ingestion
│   │   ├── routers/             # foods, logs, targets, analytics endpoints
│   │   └── services/            # nutrition parser, auto-tagger, analytics, CSV export
│   ├── tests/
│   │   └── test_api.py          # Pytest integration suite
│   └── requirements.txt
├── frontend/
│   ├── android/                 # Capacitor Android Studio project
│   ├── public/data/foods.json   # Bundled offline food catalog for Android APK
│   ├── src/
│   │   ├── App.tsx              # Sidebar shell & floating + Add Meal button
│   │   ├── api.ts               # Typed API client (auto-switches to offline mode on Android)
│   │   ├── types.ts             # TypeScript interfaces
│   │   ├── offline/             # Client-side nutrition parser, analytics & storage engine
│   │   └── components/          # Dashboard, CustomFoodMixBuilder, QuickLogModal,
│   │                            # MealLedgerView, FoodLibraryView, TargetsView, AnalyticsView
│   ├── capacitor.config.ts
│   ├── package.json
│   └── vite.config.ts
├── dataset/
│   ├── indian_foods_nutrition_1014.csv
│   ├── packaged_foods_india.csv
│   └── IFCT2017.pdf
├── LICENSE
└── README.md
```

---

## Android App, PC Desktop App & Mobile PWA

### Android App (`NutriLedger-v1.1.0-android.apk`)
Download **`NutriLedger-v1.1.0-android.apk`** from the [Releases](https://github.com/BogguAjayKumar/nutriledger-diet-analysis/releases) page and install it directly on your Android device — **works completely offline** with the bundled **2,010+ foods** catalog, natural-language meal parser, custom food mix builder, analytics, and CSV export (no PC server required).

To build the Android APK yourself from source:
```powershell
cd frontend
npm install
npm run build
npx cap sync android
# Open frontend/android in Android Studio (Build > Build APK(s)), or via CLI:
cd android
.\gradlew.bat assembleDebug
```

### Windows Desktop App (`NutriLedger.exe`)
Download **`NutriLedger-v1.0.0-win64.zip`** (or **`NutriLedger.exe`**) from the [Releases](https://github.com/BogguAjayKumar/nutriledger-diet-analysis/releases) page and double-click `NutriLedger.exe` — no Python or Node installation required. It comes pre-bundled with **2,010+ foods** and saves your personal meal logs locally in `%LOCALAPPDATA%\NutriLedger\data`.

To build `NutriLedger.exe` yourself from source:
```powershell
powershell -ExecutionPolicy Bypass -File build_app.ps1
```

### Mobile App (Android & iOS PWA)
NutriLedger includes a responsive mobile bottom navigation bar, mobile bottom-sheet meal logger, and full **Progressive Web App (PWA)** manifest & service worker:
1. Run NutriLedger on your PC (`NutriLedger.exe` or `uvicorn`).
2. Open **Daily Goals** inside the app to copy your **Mobile Wi-Fi URL** (e.g., `http://192.168.x.x:8765`).
3. Open that URL on your phone (on the same Wi-Fi) and tap **Add to Home Screen / Install App**.

---

## Getting Started (Development)

### 1. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
# macOS/Linux:
# .venv/bin/pip install -r requirements.txt
```

### 2. Ingest Bundled Indian Datasets (Optional — Adds 2,400+ Foods)
```bash
# From project root (Windows PowerShell):
backend\.venv\Scripts\python.exe backend\app\ingest_datasets.py
```
> **Note on Open Food Facts (14 GB dump):** `en.openfoodfacts.org.products.csv` and the compiled `openfoodfacts_local.db` are excluded from git due to GitHub's 100 MB file size limit. If you place `en.openfoodfacts.org.products.csv` in `dataset/` and run `ingest_datasets.py`, it will automatically build the local SQLite FTS5 index (`openfoodfacts_local.db`). Without it, the Global Search tab falls back to the live Open Food Facts API.

### 3. Run the Backend & Frontend
```bash
# Terminal 1 — FastAPI (port 8000)
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000

# Terminal 2 — Vite React Frontend (port 5173)
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173/` in your browser (API docs at `http://127.0.0.1:8000/docs`).

---

## Running Tests & Production Build
```bash
# Backend integration tests
backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# Frontend TypeScript check + Vite production build
cd frontend
npm run build
```

---

## License
Released under the [MIT License](LICENSE).
