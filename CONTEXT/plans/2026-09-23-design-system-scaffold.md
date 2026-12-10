# Design-System Scaffold Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stand up the React design-system scaffold specified in `CONTEXT/DESIGN.md` — tokens, primitive components, and the app shell (black sidebar, off-white canvas, lime accent, ambient 3D) — with mocked data and placeholder routes, so every later TASKS.md phase builds UI on a working foundation.

**Architecture:** React 18 + TypeScript strict + Vite with plain CSS custom properties on `:root` (no Tailwind, no CSS-in-JS — the tokens ARE the system, and plain CSS keeps them inspectable). Component tests run in jsdom via Vitest + @testing-library/react; the 3D layer runs on Three.js in a requestAnimationFrame loop that pauses under `prefers-reduced-motion` and when the tab is hidden. All data is mocked in `src/features/mocks/` with shapes matching ARCHITECTURE §6.2/§6.5 response envelopes, so later phases swap mocks for real Axios calls without touching components.

**Tech Stack:** React 18, TypeScript (strict), Vite 5, Vitest + @testing-library/react + jsdom, react-router-dom v6, three (r160+). No other runtime deps. Node ≥ 20.

**Ground rules for the engineer (read first):**

- This is **Operate-mode** product UI (per the impeccable skill): every interactive component ships with default, hover, focus-visible, disabled states; motion is 120–200 ms ease-out; no page-load choreography; `prefers-reduced-motion` is honored globally.
- `CONTEXT/DESIGN.md` is the visual authority. Values below are copied from it. If you find a conflict, DESIGN.md wins.
- Security posture for this scaffold (from `CONTEXT/AGENT.md` §3, invariant I4): **no `localStorage`, no `sessionStorage`, no cookies anywhere in frontend code.** A static test enforces this.
- No real crypto, no backend calls. Mocks only. Do not invent endpoints.
- One task = one commit. Run the tests before every commit.

---

## Task 0: Scaffold the Vite project

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `index.html`, `.eslintrc.cjs`, `.gitignore`
- Create: `src/main.tsx`, `src/App.tsx`, `src/vite-env.d.ts`

**Step 1: Create the project files**

`package.json`:

```json
{
  "name": "privacy-vault-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src --ext ts,tsx --max-warnings 0"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.26.0",
    "three": "^0.169.0"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.4.8",
    "@testing-library/react": "^16.0.0",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@types/three": "^0.169.0",
    "@vitejs/plugin-react": "^4.3.1",
    "jsdom": "^24.1.0",
    "typescript": "^5.5.4",
    "vite": "^5.4.0",
    "vitest": "^2.0.5",
    "eslint": "^8.57.0",
    "@typescript-eslint/eslint-plugin": "^7.18.0",
    "@typescript-eslint/parser": "^7.18.0",
    "eslint-plugin-react-hooks": "^4.6.2"
  }
}
```

`vite.config.ts`:

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: true,
  },
});
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "noEmit": true,
    "types": ["vitest/globals", "@testing-library/jest-dom"]
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

`tsconfig.node.json`:

```json
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer" />
    <title>Privacy Vault</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`.eslintrc.cjs`:

```js
module.exports = {
  root: true,
  env: { browser: true, es2022: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', '.eslintrc.cjs'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-hooks'],
  rules: {
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  },
};
```

`.gitignore`:

```
node_modules
dist
*.local
.env
```

`src/vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
```

`src/main.tsx`:

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
```

`src/App.tsx` (temporary — Tasks 8/9 replace it):

```tsx
export default function App() {
  return <div>Privacy Vault scaffold</div>;
}
```

**Step 2: Install and verify the toolchain**

Run: `cd frontend && npm install`
Expected: completes without errors.

Run: `npm run build`
Expected: compiles clean (`tsc --noEmit && vite build` succeeds).

**Step 3: Commit**

```bash
git add frontend/
git commit -m "chore: scaffold Vite + React + TS frontend per DESIGN.md stack"
```

> Note: all remaining tasks assume cwd `frontend/`.

---

## Task 1: Design tokens (`src/styles/tokens.css`)

**Files:**
- Create: `frontend/src/styles/tokens.css`
- Test: `frontend/src/test/tokens.test.ts`

**Step 1: Write the failing test**

`src/test/tokens.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(
  resolve(__dirname, '../styles/tokens.css'),
  'utf-8',
);

describe('design tokens', () => {
  it('pins the DESIGN.md palette', () => {
    expect(css).toContain('--color-canvas: #F7F6F3');
    expect(css).toContain('--color-surface: #FFFFFF');
    expect(css).toContain('--color-sidebar: #111111');
    expect(css).toContain('--color-accent: #7EDB3A');
    expect(css).toContain('--color-accent-tint: #EEFBE7');
    expect(css).toContain('--color-ink: #151515');
    expect(css).toContain('--color-ink-muted: #777777');
    expect(css).toContain('--color-border: #E8E8E5');
  });

  it('defines the four-step risk scale', () => {
    expect(css).toContain('--color-risk-low: #7EDB3A');
    expect(css).toContain('--color-risk-medium: #F2B33D');
    expect(css).toContain('--color-risk-high: #F07A2F');
    expect(css).toContain('--color-risk-critical: #E5484D');
  });

  it('defines the ceremony surface', () => {
    expect(css).toContain('--color-ceremony: #0E0E0E');
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/tokens.test.ts`
Expected: FAIL — file `tokens.css` does not exist.

**Step 3: Write the tokens file**

`src/styles/tokens.css`:

```css
/* Single source of truth for every visual value in the app.
   Source: CONTEXT/DESIGN.md — do not hardcode these values elsewhere. */
:root {
  /* Canvas & surfaces */
  --color-canvas: #F7F6F3;
  --color-surface: #FFFFFF;
  --color-surface-warm: #FCFCFA;

  /* Sidebar & ceremony */
  --color-sidebar: #111111;
  --color-sidebar-ink: #F5F5F4;
  --color-ceremony: #0E0E0E;
  --color-ceremony-ink: #F5F1E8;

  /* Text */
  --color-ink: #151515;
  --color-ink-soft: #2F3437;
  --color-ink-muted: #777777;
  --color-ink-faint: #8A8A8A;

  /* Lines */
  --color-border: #E8E8E5;
  --color-border-strong: #D8D8D4;

  /* Accent — "protected, verified, healthy" only */
  --color-accent: #7EDB3A;
  --color-accent-strong: #6CCB2E;
  --color-accent-tint: #EEFBE7;
  --color-accent-ink: #2E5A0E;

  /* Risk scale (chips, gauge, charts — same values everywhere) */
  --color-risk-low: #7EDB3A;
  --color-risk-medium: #F2B33D;
  --color-risk-high: #F07A2F;
  --color-risk-critical: #E5484D;
  --color-risk-medium-tint: #FDF4E3;
  --color-risk-high-tint: #FDEEE3;
  --color-risk-critical-tint: #FCE9EA;
  --color-info: #5B8DEF;

  /* Radii */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;
  --radius-xl: 20px;

  /* Spacing (4px base) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --space-8: 64px;

  /* Shadows — subtle, ambient, per DESIGN.md */
  --shadow-card: 0 1px 2px rgba(21, 21, 21, 0.04), 0 4px 16px rgba(21, 21, 21, 0.05);
  --shadow-pop: 0 8px 32px rgba(21, 21, 21, 0.14);

  /* Motion — Operate mode: fast, purposeful */
  --duration-fast: 120ms;
  --duration: 180ms;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);

  /* Type scale — fixed rem, ratio ~1.2 (no fluid clamps in product UI) */
  --font-sans: 'Geist Sans', 'Manrope', 'Plus Jakarta Sans', system-ui, sans-serif;
  --font-mono: 'Geist Mono', 'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace;
  --text-xs: 0.75rem;
  --text-sm: 0.8125rem;
  --text-md: 0.9375rem;
  --text-lg: 1.125rem;
  --text-xl: 1.375rem;
  --text-2xl: 1.75rem;
  --text-metric: 2.25rem;
}
```

Note the fonts are declared with system fallbacks; self-hosting Geist happens in Task 3.

**Step 4: Run test to verify it passes**

Run: `npm test -- src/test/tokens.test.ts`
Expected: PASS (3 tests).

**Step 5: Commit**

```bash
git add src/styles/tokens.css src/test/tokens.test.ts
git commit -m "feat: design tokens from CONTEXT/DESIGN.md palette"
```

---

## Task 2: Global styles, fonts import, reduced-motion

**Files:**
- Create: `frontend/src/styles/global.css`
- Modify: `frontend/src/main.tsx` (import the CSS)

**Step 1: Write the global stylesheet**

`src/styles/global.css`:

```css
@import './tokens.css';
@import '@fontsource/geist-sans/400.css';
@import '@fontsource/geist-sans/500.css';
@import '@fontsource/geist-sans/600.css';
@import '@fontsource/geist-sans/700.css';
@import '@fontsource/geist-mono/400.css';
@import '@fontsource/geist-mono/500.css';

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--text-md);
  line-height: 1.5;
  color: var(--color-ink);
  background: var(--color-canvas);
  -webkit-font-smoothing: antialiased;
}

h1, h2, h3, h4 {
  margin: 0;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

p {
  margin: 0;
}

a {
  color: inherit;
  text-decoration: none;
}

button {
  font: inherit;
  cursor: pointer;
}

:focus-visible {
  outline: 2px solid var(--color-accent-strong);
  outline-offset: 2px;
}

::selection {
  background: var(--color-accent-tint);
}

/* Mono material: keys, hashes, codes, URLs. Never tiny. (DESIGN.md) */
.mono {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  letter-spacing: 0.04em;
}

.tnum {
  font-variant-numeric: tabular-nums;
}

/* Global reduced-motion: stop the 3D loop is handled in JS (Task 5);
   this kills all CSS transitions. */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

**Step 2: Add the font packages**

Run: `npm install @fontsource/geist-sans @fontsource/geist-mono`
Expected: completes without errors. (Self-hosted fonts — no third-party script tags, per AGENT.md invariant I12.)

**Step 3: Wire the import**

In `src/main.tsx`, add as the first import:

```ts
import './styles/global.css';
```

**Step 4: Verify the build**

Run: `npm run build`
Expected: PASS — fonts bundled, no errors.

**Step 5: Commit**

```bash
git add src/styles/global.css src/main.tsx package.json package-lock.json
git commit -m "feat: global styles, self-hosted Geist fonts, reduced-motion guard"
```

---

## Task 3: Mock data layer

**Files:**
- Create: `frontend/src/features/mocks/types.ts`
- Create: `frontend/src/features/mocks/vault.ts`
- Test: `frontend/src/test/mocks.test.ts`

**Step 1: Write the failing test**

`src/test/mocks.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { MOCK_FILES, MOCK_STATS, MOCK_RISK_SUMMARY } from '../features/mocks/vault';
import { isEnvelope } from '../features/mocks/types';

describe('mock data layer', () => {
  it('stats match the ARCHITECTURE §6.2 /vault/stats shape', () => {
    expect(MOCK_STATS).toMatchObject({
      total_files: expect.any(Number),
      total_size_bytes: expect.any(Number),
      active_shares: expect.any(Number),
    });
  });

  it('every mock file is a vault file record', () => {
    for (const f of MOCK_FILES) {
      expect(f.data_id).toMatch(/^dat_/);
      expect(['Identity', 'Financial', 'Medical', 'Location', 'Communication']).toContain(f.category);
      expect(['active', 'shared', 'archived']).toContain(f.status);
      expect(f.risk_score).toBeGreaterThanOrEqual(0);
      expect(f.risk_score).toBeLessThanOrEqual(100);
    }
  });

  it('risk summary buckets are exhaustive and non-negative', () => {
    const total = Object.values(MOCK_RISK_SUMMARY).reduce((a, b) => a + b, 0);
    expect(total).toBe(MOCK_FILES.length);
  });

  it('envelope helper validates API response envelopes', () => {
    expect(isEnvelope({ status: 'success', data: {}, error: null })).toBe(true);
    expect(isEnvelope({ status: 'error', data: null, error: { code: 'X', message: 'x' } })).toBe(true);
    expect(isEnvelope({ foo: 1 })).toBe(false);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/mocks.test.ts`
Expected: FAIL — module `../features/mocks/vault` does not exist.

**Step 3: Write the types**

`src/features/mocks/types.ts`:

```ts
/** API envelope per ARCHITECTURE §6. */
export interface ApiEnvelope<T> {
  status: 'success' | 'error';
  data: T | null;
  error: { code: string; message: string } | null;
}

export function isEnvelope(v: unknown): boolean {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    (o.status === 'success' || o.status === 'error') &&
    'data' in o &&
    'error' in o
  );
}

/** The five data categories from ARCHITECTURE §10.2. */
export const DATA_CATEGORIES = [
  'Identity',
  'Financial',
  'Medical',
  'Location',
  'Communication',
] as const;
export type DataCategory = (typeof DATA_CATEGORIES)[number];

export type RiskCategory = 'low' | 'medium' | 'high' | 'critical';
export type FileStatus = 'active' | 'shared' | 'archived';

export interface VaultFile {
  data_id: string;
  /** Mocks show plaintext names; real client decrypts filename ciphertext (ADR-006). */
  filename: string;
  category: DataCategory;
  size_bytes: number;
  uploaded_at: string; // ISO-8601
  risk_score: number; // 0–100
  risk_category: RiskCategory;
  status: FileStatus;
}

export interface VaultStats {
  total_files: number;
  total_size_bytes: number;
  active_shares: number;
  overall_risk: number;
}

export type RiskSummary = Record<RiskCategory, number>;

export interface SecurityAlert {
  alert_id: string;
  severity: RiskCategory;
  description: string;
  created_at: string;
  acknowledged: boolean;
}
```

**Step 4: Write the mocks**

`src/features/mocks/vault.ts`:

```ts
import type {
  RiskSummary,
  SecurityAlert,
  VaultFile,
  VaultStats,
} from './types';

const day = 86_400_000;
const iso = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * day).toISOString();

export const MOCK_FILES: VaultFile[] = [
  {
    data_id: 'dat_01',
    filename: 'passport_scan.pdf',
    category: 'Identity',
    size_bytes: 2_411_520,
    uploaded_at: iso(2),
    risk_score: 82,
    risk_category: 'high',
    status: 'active',
  },
  {
    data_id: 'dat_02',
    filename: 'bank_statement_mar.pdf',
    category: 'Financial',
    size_bytes: 184_320,
    uploaded_at: iso(5),
    risk_score: 41,
    risk_category: 'medium',
    status: 'shared',
  },
  {
    data_id: 'dat_03',
    filename: 'blood_report.pdf',
    category: 'Medical',
    size_bytes: 665_600,
    uploaded_at: iso(9),
    risk_score: 63,
    risk_category: 'medium',
    status: 'active',
  },
  {
    data_id: 'dat_04',
    filename: 'home_location_history.csv',
    category: 'Location',
    size_bytes: 32_768,
    uploaded_at: iso(14),
    risk_score: 88,
    risk_category: 'critical',
    status: 'active',
  },
  {
    data_id: 'dat_05',
    filename: 'chat_export.txt',
    category: 'Communication',
    size_bytes: 12_288,
    uploaded_at: iso(21),
    risk_score: 24,
    risk_category: 'low',
    status: 'archived',
  },
  {
    data_id: 'dat_06',
    filename: 'pan_card.jpg',
    category: 'Identity',
    size_bytes: 819_200,
    uploaded_at: iso(30),
    risk_score: 79,
    risk_category: 'high',
    status: 'active',
  },
];

export const MOCK_STATS: VaultStats = {
  total_files: MOCK_FILES.length,
  total_size_bytes: MOCK_FILES.reduce((a, f) => a + f.size_bytes, 0),
  active_shares: 2,
  overall_risk: 63,
};

export const MOCK_RISK_SUMMARY: RiskSummary = {
  low: 1,
  medium: 2,
  high: 2,
  critical: 1,
};

export const MOCK_ALERTS: SecurityAlert[] = [
  {
    alert_id: 'alr_01',
    severity: 'high',
    description: 'Share link dat_02 was accessed from 3 distinct IPs within 1 hour.',
    created_at: iso(0),
    acknowledged: false,
  },
  {
    alert_id: 'alr_02',
    severity: 'medium',
    description: 'File age exceeded 50% of its category retention period.',
    created_at: iso(1),
    acknowledged: false,
  },
];
```

**Step 5: Run test to verify it passes**

Run: `npm test -- src/test/mocks.test.ts`
Expected: PASS (4 tests).

**Step 6: Commit**

```bash
git add src/features/mocks src/test/mocks.test.ts
git commit -m "feat: mock vault data matching ARCHITECTURE API shapes"
```

---

## Task 4: StatusChip + RiskChip primitives

**Files:**
- Create: `frontend/src/components/StatusChip.tsx`
- Create: `frontend/src/components/RiskChip.tsx`
- Create: `frontend/src/components/chips.css`
- Test: `frontend/src/test/chips.test.tsx`

**Step 1: Write the failing test**

`src/test/chips.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RiskChip from '../components/RiskChip';
import StatusChip from '../components/StatusChip';

describe('RiskChip', () => {
  it('renders the human label for a score', () => {
    render(<RiskChip score={82} />);
    expect(screen.getByText('High')).toBeInTheDocument();
  });

  it('maps scores to the four buckets at the boundaries', () => {
    const renderAt = (n: number) => {
      const { unmount } = render(<RiskChip score={n} />);
      const label = screen.getByRole('status').textContent;
      unmount();
      return label;
    };
    expect(renderAt(0)).toBe('Low');
    expect(renderAt(29)).toBe('Low');
    expect(renderAt(30)).toBe('Medium');
    expect(renderAt(60)).toBe('High');
    expect(renderAt(80)).toBe('Critical');
    expect(renderAt(100)).toBe('Critical');
  });

  it('colors by bucket, not by decoration', () => {
    render(<RiskChip score={90} />);
    expect(screen.getByRole('status').className).toContain('critical');
  });
});

describe('StatusChip', () => {
  it('renders known statuses', () => {
    render(<StatusChip status="shared" />);
    expect(screen.getByText('Shared')).toBeInTheDocument();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/chips.test.tsx`
Expected: FAIL — components do not exist.

**Step 3: Implement the chips**

`src/components/chips.css`:

```css
.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 2px var(--space-3);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
}

.chip::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.chip-low      { color: var(--color-accent-ink); background: var(--color-accent-tint); }
.chip-medium   { color: #7A5410; background: var(--color-risk-medium-tint); }
.chip-high     { color: #8A3D12; background: var(--color-risk-high-tint); }
.chip-critical { color: #8E1F2A; background: var(--color-risk-critical-tint); }

.chip-status {
  color: var(--color-ink-muted);
  background: var(--color-canvas);
  border-color: var(--color-border);
}

.chip-active   { color: var(--color-accent-ink); background: var(--color-accent-tint); }
.chip-archived { color: var(--color-ink-faint); background: var(--color-surface); }
```

`src/components/risk.ts`:

```ts
import type { RiskCategory } from '../features/mocks/types';

/** Buckets from ARCHITECTURE §19.2: 0–29 low, 30–59 medium, 60–79 high, 80+ critical. */
export function riskBucket(score: number): RiskCategory {
  if (score >= 80) return 'critical';
  if (score >= 60) return 'high';
  if (score >= 30) return 'medium';
  return 'low';
}

export const RISK_LABEL: Record<RiskCategory, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};
```

`src/components/RiskChip.tsx`:

```tsx
import type { RiskCategory } from '../features/mocks/types';
import { RISK_LABEL, riskBucket } from './risk';
import './chips.css';

export function RiskChip({ score }: { score: number }) {
  const bucket: RiskCategory = riskBucket(score);
  return (
    <span role="status" className={`chip chip-${bucket}`}>
      {RISK_LABEL[bucket]}
    </span>
  );
}

export default RiskChip;
```

`src/components/StatusChip.tsx`:

```tsx
import './chips.css';

const LABELS: Record<string, string> = {
  active: 'Active',
  shared: 'Shared',
  archived: 'Archived',
  pending: 'Pending',
  expired: 'Expired',
  revoked: 'Revoked',
};

export function StatusChip({ status }: { status: string }) {
  const known = status in LABELS;
  const cls = ['active', 'archived'].includes(status) ? `chip-${status}` : 'chip-status';
  return (
    <span role="status" className={`chip ${cls}`}>
      {known ? LABELS[status] : status}
    </span>
  );
}

export default StatusChip;
```

**Step 4: Run test to verify it passes**

Run: `npm test -- src/test/chips.test.tsx`
Expected: PASS (4 tests).

**Step 5: Commit**

```bash
git add src/components/StatusChip.tsx src/components/RiskChip.tsx src/components/chips.css src/components/risk.ts src/test/chips.test.tsx
git commit -m "feat: risk + status chips with boundary-tested buckets"
```

---

## Task 5: Ambient 3D background layer

**Files:**
- Create: `frontend/src/components/AmbientBackground.tsx`
- Create: `frontend/src/components/ambient-background.css`

**Step 1: Implement the layer**

`src/components/AmbientBackground.tsx`:

```tsx
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import './ambient-background.css';

/**
 * DESIGN.md 3D direction: a slowly rotating translucent wireframe "vault drum"
 * with a faint node field. Fixed, ambient, very low contrast. Pauses on
 * prefers-reduced-motion and hidden tabs. Never interactive.
 */
export function AmbientBackground({ intensity = 1 }: { intensity?: number }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 14);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    // Wireframe vault drum: cylinder + inner core.
    const group = new THREE.Group();
    const lime = new THREE.Color('#7EDB3A');
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.2, 6, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x2a2a2a,
        wireframe: true,
        transparent: true,
        opacity: 0.14 * intensity,
      }),
    );
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.6, 1),
      new THREE.MeshBasicMaterial({
        color: lime,
        wireframe: true,
        transparent: true,
        opacity: 0.1 * intensity,
      }),
    );
    group.add(drum, core);
    scene.add(group);

    // Drifting node field.
    const N = 90;
    const positions = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 4;
    }
    const nodes = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3),
      ),
      new THREE.PointsMaterial({
        color: lime,
        size: 0.07,
        transparent: true,
        opacity: 0.16 * intensity,
      }),
    );
    scene.add(nodes);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0;
    let running = !reduced;
    const tick = () => {
      group.rotation.y += 0.0016;
      group.rotation.x = Math.sin(Date.now() * 0.00012) * 0.08;
      nodes.rotation.y -= 0.0006;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      running = !reduced && !document.hidden;
      if (running) raf = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (running) raf = requestAnimationFrame(tick);
    else renderer.render(scene, camera); // reduced motion: one static frame

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [intensity]);

  return <div ref={mountRef} className="ambient-3d" aria-hidden="true" />;
}

export default AmbientBackground;
```

`src/components/ambient-background.css`:

```css
.ambient-3d {
  position: fixed;
  inset: 0;
  z-index: 0; /* content layers sit at z-index 1+ */
  pointer-events: none;
}
```

**Step 2: Verify the build and test run**

Run: `npm run build`
Expected: PASS.

Run: `npm test`
Expected: all previous tests still PASS (jsdom has no WebGL; the component only runs its effect in a real browser — no test needed for a pure visual layer; its behavior contract is `aria-hidden` + fixed position, enforced by CSS above).

**Step 3: Commit**

```bash
git add src/components/AmbientBackground.tsx src/components/ambient-background.css
git commit -m "feat: ambient wireframe vault-drum 3D background per DESIGN.md"
```

---

## Task 6: Button primitive (all states)

**Files:**
- Create: `frontend/src/components/Button.tsx`
- Create: `frontend/src/components/button.css`
- Test: `frontend/src/test/button.test.tsx`

**Step 1: Write the failing test**

`src/test/button.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Button from '../components/Button';

describe('Button', () => {
  it('renders variants and disables', () => {
    render(
      <>
        <Button variant="primary">Save</Button>
        <Button variant="secondary">Cancel</Button>
        <Button variant="danger">Delete vault</Button>
        <Button disabled>Locked</Button>
      </>,
    );
    expect(screen.getByText('Save').className).toContain('primary');
    expect(screen.getByText('Cancel').className).toContain('secondary');
    expect(screen.getByText('Delete vault').className).toContain('danger');
    expect(screen.getByText('Locked')).toBeDisabled();
  });

  it('handles clicks', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByText('Go'));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
```

Note: `@testing-library/user-event` is not yet installed. Run first:

```bash
npm install -D @testing-library/user-event
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/button.test.tsx`
Expected: FAIL — `Button` does not exist.

**Step 3: Implement**

`src/components/button.css`:

```css
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: 10px var(--space-5);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font-weight: 600;
  font-size: var(--text-md);
  transition:
    background var(--duration) var(--ease-out),
    border-color var(--duration) var(--ease-out),
    color var(--duration) var(--ease-out),
    transform var(--duration-fast) var(--ease-out);
}

.btn:active:not(:disabled) {
  transform: translateY(1px);
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--color-ink);
  color: var(--color-surface);
}
.btn-primary:hover:not(:disabled) {
  background: #000;
}

.btn-secondary {
  background: var(--color-surface);
  color: var(--color-ink);
  border-color: var(--color-border-strong);
}
.btn-secondary:hover:not(:disabled) {
  border-color: var(--color-ink-faint);
}

.btn-danger {
  background: var(--color-surface);
  color: var(--color-risk-critical);
  border-color: var(--color-risk-critical);
}
.btn-danger:hover:not(:disabled) {
  background: var(--color-risk-critical);
  color: var(--color-surface);
}
```

Design note: the primary button is **charcoal, not lime** (DESIGN.md: lime is semantic — encrypted/verified/healthy — never decoration).

`src/components/Button.tsx`:

```tsx
import type { ButtonHTMLAttributes } from 'react';
import './button.css';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
}

export function Button({ variant = 'primary', className, ...rest }: ButtonProps) {
  return <button className={`btn btn-${variant} ${className ?? ''}`} {...rest} />;
}

export default Button;
```

**Step 4: Run test to verify it passes**

Run: `npm test -- src/test/button.test.tsx`
Expected: PASS (2 tests).

**Step 5: Commit**

```bash
git add src/components/Button.tsx src/components/button.css src/test/button.test.tsx package.json package-lock.json
git commit -m "feat: button primitive with charcoal-primary rule"
```

---

## Task 7: Card, MetricCard, and static security-test

**Files:**
- Create: `frontend/src/components/Card.tsx`
- Create: `frontend/src/components/MetricCard.tsx`
- Create: `frontend/src/components/card.css`
- Test: `frontend/src/test/card.test.tsx`
- Test: `frontend/src/test/security-static.test.ts`

**Step 1: Write the failing tests**

`src/test/card.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from '../components/Card';
import { MetricCard } from '../components/MetricCard';

describe('Card', () => {
  it('renders children inside a card surface', () => {
    render(
      <Card title="Risk assessment">
        <p>Body content</p>
      </Card>,
    );
    expect(screen.getByText('Risk assessment')).toBeInTheDocument();
    expect(screen.getByText('Body content')).toBeInTheDocument();
  });
});

describe('MetricCard', () => {
  it('renders label, value and hint', () => {
    render(<MetricCard label="Total files" value={6} hint="2 shared" />);
    expect(screen.getByText('Total files')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('2 shared')).toBeInTheDocument();
  });

  it('renders string values (e.g. formatted sizes)', () => {
    render(<MetricCard label="Storage" value="4.1 MB" />);
    expect(screen.getByText('4.1 MB')).toBeInTheDocument();
  });
});
```

`src/test/security-static.test.ts`:

```ts
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AGENT.md invariant I4: no browser storage in frontend code.
// Mocks/tests excluded; components/features must stay clean.

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return p;
  });
}

function srcFiles(): string[] {
  const root = join(__dirname, '..');
  return walk(join(root, 'src'))
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .filter((f) => !f.includes('test') && !f.includes('mocks'));
}

describe('security static checks', () => {
  it('never touches localStorage/sessionStorage (invariant I4)', () => {
    for (const f of srcFiles()) {
      const code = readFileSync(f, 'utf-8');
      expect(code, `${f} uses browser storage`).not.toMatch(
        /\b(localStorage|sessionStorage)\b/,
      );
    }
  });

  it('no inline event handlers (I12 hygiene; CSP-ready)', () => {
    for (const f of srcFiles()) {
      const code = readFileSync(f, 'utf-8');
      expect(code, `${f} uses an inline handler`).not.toMatch(
        /<(button|div|span|input)[^>]*onClick=/,
      );
    }
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npm test -- src/test/card.test.tsx src/test/security-static.test.ts`
Expected: FAIL — `Card`/`MetricCard` do not exist.

**Step 3: Implement**

`src/components/card.css`:

```css
.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: var(--space-5);
}

.card-title {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--color-ink);
  margin-bottom: var(--space-4);
}

.metric-card .metric-value {
  font-size: var(--text-metric);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--color-ink);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.metric-card .metric-label {
  font-size: var(--text-sm);
  color: var(--color-ink-muted);
  margin-top: var(--space-2);
}

.metric-card .metric-hint {
  font-size: var(--text-xs);
  color: var(--color-ink-faint);
  margin-top: var(--space-1);
}
```

`src/components/Card.tsx`:

```tsx
import type { ReactNode } from 'react';
import './card.css';

export function Card({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className ?? ''}`}>
      {title && <h3 className="card-title">{title}</h3>}
      {children}
    </section>
  );
}

export default Card;
```

`src/components/MetricCard.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Card } from './Card';

export function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card className="metric-card">
      <div className="metric-value tnum">{value}</div>
      <div className="metric-label">{label}</div>
      {hint && <div className="metric-hint">{hint}</div>}
    </Card>
  );
}

export default MetricCard;
```

(`tnum` class comes from `global.css` — tabular numerals per DESIGN.md.)

**Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all suites green (tokens, mocks, chips, card, security-static).

**Step 5: Commit**

```bash
git add src/components/Card.tsx src/components/MetricCard.tsx src/components/card.css src/test/card.test.tsx src/test/security-static.test.ts
git commit -m "feat: card + metric card, static I4/CSP security tests"
```

---

## Task 8: App shell — sidebar, top bar, lock-state indicator

**Files:**
- Create: `frontend/src/shell/Sidebar.tsx`
- Create: `frontend/src/shell/TopBar.tsx`
- Create: `frontend/src/shell/AppShell.tsx`
- Create: `frontend/src/shell/shell.css`
- Create: `frontend/src/features/mocks/session.ts`
- Modify: `frontend/src/App.tsx` (wire routing)

**Step 1: Write the failing test**

`src/test/shell.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import AppShell from '../shell/AppShell';

function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/vault']}>
      <AppShell />
    </MemoryRouter>,
  );
}

describe('AppShell', () => {
  it('shows the lock-state indicator (Unlocked by default mock)', () => {
    renderShell();
    expect(screen.getByText('Unlocked')).toBeInTheDocument();
  });

  it('renders primary nav for the user role', () => {
    renderShell();
    for (const item of ['Dashboard', 'Files', 'Sharing', 'Consent', 'Risk', 'Audit', 'Alerts', 'Settings']) {
      expect(screen.getByRole('link', { name: item })).toBeInTheDocument();
    }
  });

  it('hides admin group for non-admin mock session', () => {
    renderShell();
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
  });

  it('routes /vault to the dashboard placeholder', () => {
    renderShell();
    expect(screen.getByText('Vault Dashboard')).toBeInTheDocument();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/shell.test.tsx`
Expected: FAIL — shell modules do not exist.

**Step 3: Implement**

`src/features/mocks/session.ts`:

```ts
export interface Session {
  userName: string;
  email: string;
  role: 'user' | 'admin';
  /** Keys in memory? Drives the lock-state indicator (DESIGN.md). */
  unlocked: boolean;
}

// Static mock. Later phases derive this from real auth state.
export const MOCK_SESSION: Session = {
  userName: 'A. Sharma',
  email: 'a.sharma@example.com',
  role: 'user',
  unlocked: true,
};
```

`src/shell/shell.css`:

```css
.shell {
  position: relative;
  z-index: 1; /* above the ambient 3D layer */
  display: grid;
  grid-template-columns: 64px 1fr;
  min-height: 100vh;
}

/* ---------- Sidebar (DESIGN.md: black, icon-only primary) ---------- */
.sidebar {
  position: sticky;
  top: 0;
  height: 100vh;
  background: var(--color-sidebar);
  color: var(--color-sidebar-ink);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-5) 0;
  gap: var(--space-2);
  z-index: 2;
}

.sidebar a {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
  color: var(--color-ink-faint);
  transition:
    background var(--duration) var(--ease-out),
    color var(--duration) var(--ease-out);
}

.sidebar a:hover {
  color: var(--color-sidebar-ink);
  background: rgba(255, 255, 255, 0.06);
}

.sidebar a.active {
  color: var(--color-accent);
  background: rgba(126, 219, 58, 0.12);
}

.sidebar-spacer {
  flex: 1;
}

/* ---------- Top bar ---------- */
.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: 0 var(--space-6);
  height: 64px;
  background: color-mix(in srgb, var(--color-canvas) 82%, transparent);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--color-border);
}

.topbar-title {
  font-size: var(--text-lg);
  font-weight: 700;
}

.topbar-spacer {
  flex: 1;
}

/* Lock-state indicator — persistent, per DESIGN.md security cues */
.lockstate {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: 600;
}

.lockstate-unlocked {
  color: var(--color-accent-ink);
  background: var(--color-accent-tint);
}

.lockstate-locked {
  color: var(--color-ink-muted);
  background: var(--color-surface);
  border: 1px solid var(--color-border-strong);
}

.lockstate::before {
  content: '';
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--color-ink);
  color: var(--color-surface);
  display: grid;
  place-items: center;
  font-size: var(--text-xs);
  font-weight: 700;
}

/* ---------- Content ---------- */
.content {
  flex: 1;
  padding: var(--space-6);
  max-width: 1200px;
  width: 100%;
  margin: 0 auto;
}

/* Small screens: keep the rail, it is icon-only already */
@media (max-width: 720px) {
  .shell {
    grid-template-columns: 56px 1fr;
  }
  .content {
    padding: var(--space-4);
  }
}
```

`src/shell/Sidebar.tsx`:

```tsx
import { NavLink } from 'react-router-dom';

const PRIMARY = [
  { to: '/vault', label: 'Dashboard', glyph: '◎' },
  { to: '/vault/files', label: 'Files', glyph: '▤' },
  { to: '/sharing', label: 'Sharing', glyph: '⇄' },
  { to: '/consent', label: 'Consent', glyph: '✓' },
  { to: '/risk', label: 'Risk', glyph: '◔' },
  { to: '/audit', label: 'Audit', glyph: '≡' },
  { to: '/alerts', label: 'Alerts', glyph: '!' },
  { to: '/settings', label: 'Settings', glyph: '⚙' },
];

const ADMIN = [
  { to: '/admin', label: 'Overview', glyph: '▦' },
  { to: '/admin/users', label: 'Users', glyph: '◉' },
  { to: '/admin/fl', label: 'Federated Learning', glyph: '⁂' },
  { to: '/admin/audit', label: 'Admin Audit', glyph: '⛓' },
];

export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  return (
    <nav className="sidebar" aria-label="Primary">
      {PRIMARY.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          aria-label={item.label}
          title={item.label}
          className={({ isActive }) => (isActive ? 'active' : '')}
        >
          {item.glyph}
        </NavLink>
      ))}
      {isAdmin && (
        <>
          <div className="sidebar-spacer" />
          {ADMIN.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              aria-label={item.label}
              title={item.label}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              {item.glyph}
            </NavLink>
          ))}
        </>
      )}
      {!isAdmin && <div className="sidebar-spacer" />}
    </nav>
  );
}

export default Sidebar;
```

Glyphs are placeholder unicode; swapping to an icon set is a cosmetic later change.

`src/shell/TopBar.tsx`:

```tsx
import type { Session } from '../features/mocks/session';
import './shell.css';

export function TopBar({ session }: { session: Session }) {
  const initials = session.userName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

  return (
    <header className="topbar">
      <span className="topbar-title">Privacy Vault</span>
      <div className="topbar-spacer" />
      <span
        className={`lockstate ${session.unlocked ? 'lockstate-unlocked' : 'lockstate-locked'}`}
        title={
          session.unlocked
            ? 'Vault keys are in memory for this session'
            : 'Locked — enter your passphrase to unlock'
        }
      >
        {session.unlocked ? 'Unlocked' : 'Locked'}
      </span>
      <span className="avatar" title={session.email}>
        {initials}
      </span>
    </header>
  );
}

export default TopBar;
```

`src/shell/AppShell.tsx`:

```tsx
import { Outlet } from 'react-router-dom';
import { AmbientBackground } from '../components/AmbientBackground';
import { MOCK_SESSION } from '../features/mocks/session';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import './shell.css';

export default function AppShell() {
  return (
    <>
      <AmbientBackground intensity={0.6} />
      <div className="shell">
        <Sidebar isAdmin={MOCK_SESSION.role === 'admin'} />
        <div className="main">
          <TopBar session={MOCK_SESSION} />
          <main className="content">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
}

export default AppShell;
```

`src/App.tsx` (replace the placeholder):

```tsx
import { Route, Routes } from 'react-router-dom';
import AppShell from './shell/AppShell';

function Placeholder({ title }: { title: string }) {
  return <h1 style={{ fontSize: 'var(--text-2xl)' }}>{title}</h1>;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/vault" element={<Placeholder title="Vault Dashboard" />} />
        <Route path="/vault/files" element={<Placeholder title="Files" />} />
        <Route path="/sharing" element={<Placeholder title="Sharing" />} />
        <Route path="/consent" element={<Placeholder title="Consent" />} />
        <Route path="/risk" element={<Placeholder title="Risk" />} />
        <Route path="/audit" element={<Placeholder title="Audit" />} />
        <Route path="/alerts" element={<Placeholder title="Alerts" />} />
        <Route path="/settings" element={<Placeholder title="Settings" />} />
        <Route path="/admin" element={<Placeholder title="Admin Overview" />} />
        <Route path="*" element={<Placeholder title="Not Found" />} />
      </Route>
    </Routes>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `npm test -- src/test/shell.test.tsx`
Expected: PASS (4 tests).

**Step 5: Verify manually**

Run: `npm run dev`
Open: `http://localhost:5173/vault`
Expected: black icon rail on the left, off-white canvas, subtle wireframe drum drifting behind content, "Unlocked" pill in the top bar, "Vault Dashboard" heading.

**Step 6: Commit**

```bash
git add src/shell src/features/mocks/session.ts src/App.tsx src/test/shell.test.tsx
git commit -m "feat: app shell with sidebar, lock-state top bar, routed placeholders"
```

---

## Task 9: Vault Dashboard page

**Files:**
- Create: `frontend/src/features/dashboard/DashboardPage.tsx`
- Create: `frontend/src/features/dashboard/dashboard.css`
- Create: `frontend/src/features/dashboard/RiskBars.tsx`
- Modify: `frontend/src/App.tsx` (use the real page at `/vault`)

**Step 1: Write the failing test**

`src/test/dashboard.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DashboardPage from '../features/dashboard/DashboardPage';

describe('DashboardPage', () => {
  it('renders the four metric cards', () => {
    render(<DashboardPage />);
    expect(screen.getByText('Total files')).toBeInTheDocument();
    expect(screen.getByText('Storage')).toBeInTheDocument();
    expect(screen.getByText('Active shares')).toBeInTheDocument();
    expect(screen.getByText('Overall risk')).toBeInTheDocument();
  });

  it('shows recent files with risk chips', () => {
    render(<DashboardPage />);
    expect(screen.getByText('passport_scan.pdf')).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
  });

  it('renders the risk distribution with all four buckets', () => {
    render(<DashboardPage />);
    for (const label of ['Low', 'Medium', 'High', 'Critical']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/dashboard.test.tsx`
Expected: FAIL — module does not exist.

**Step 3: Implement**

`src/features/dashboard/RiskBars.tsx`:

```tsx
import { RISK_LABEL } from '../../components/risk';
import type { RiskCategory, RiskSummary } from '../mocks/types';

const ORDER: RiskCategory[] = ['low', 'medium', 'high', 'critical'];

/** Minimal distribution bars. Thin lines, restrained labels — DESIGN.md chart rule. */
export function RiskBars({ summary }: { summary: RiskSummary }) {
  const total = ORDER.reduce((a, k) => a + summary[k], 0) || 1;
  return (
    <div className="riskbars">
      {ORDER.map((k) => (
        <div key={k} className="riskbar-row">
          <span className="riskbar-label">{RISK_LABEL[k]}</span>
          <div className="riskbar-track">
            <div
              className={`riskbar-fill riskbar-${k}`}
              style={{ width: `${(summary[k] / total) * 100}%` }}
            />
          </div>
          <span className="riskbar-count tnum">{summary[k]}</span>
        </div>
      ))}
    </div>
  );
}

export default RiskBars;
```

`src/features/dashboard/dashboard.css`:

```css
.metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-5);
}

.dash-grid {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: var(--space-4);
  align-items: start;
}

/* Risk bars — thin, quiet */
.riskbars {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.riskbar-row {
  display: grid;
  grid-template-columns: 72px 1fr 32px;
  align-items: center;
  gap: var(--space-3);
}

.riskbar-label {
  font-size: var(--text-xs);
  color: var(--color-ink-muted);
}

.riskbar-track {
  height: 6px;
  border-radius: 999px;
  background: var(--color-canvas);
  border: 1px solid var(--color-border);
  overflow: hidden;
}

.riskbar-fill {
  height: 100%;
  border-radius: 999px;
  transition: width var(--duration) var(--ease-out);
}

.riskbar-low      { background: var(--color-risk-low); }
.riskbar-medium   { background: var(--color-risk-medium); }
.riskbar-high     { background: var(--color-risk-high); }
.riskbar-critical { background: var(--color-risk-critical); }

.riskbar-count {
  font-size: var(--text-xs);
  color: var(--color-ink-muted);
  text-align: right;
}

/* Recent files mini-table */
.filelist {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.filelist th {
  text-align: left;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-ink-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

.filelist td {
  padding: var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

.filelist tr:last-child td {
  border-bottom: none;
}

.filelist .file-name {
  font-weight: 500;
}

.filelist .file-size,
.filelist .file-date {
  color: var(--color-ink-muted);
  font-variant-numeric: tabular-nums;
}

@media (max-width: 900px) {
  .dash-grid {
    grid-template-columns: 1fr;
  }
}
```

`src/features/dashboard/DashboardPage.tsx`:

```tsx
import MetricCard from '../../components/MetricCard';
import RiskChip from '../../components/RiskChip';
import { Card } from '../../components/Card';
import {
  MOCK_FILES,
  MOCK_RISK_SUMMARY,
  MOCK_STATS,
} from '../mocks/vault';
import { RiskBars } from './RiskBars';
import './dashboard.css';

function formatSize(bytes: number): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`;
  return `${bytes} B`;
}

function formatDate(isoStr: string): string {
  return new Date(isoStr).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function DashboardPage() {
  return (
    <>
      <h1 className="page-title">Vault Dashboard</h1>
      <div className="metrics">
        <MetricCard label="Total files" value={MOCK_STATS.total_files} />
        <MetricCard label="Storage" value={formatSize(MOCK_STATS.total_size_bytes)} />
        <MetricCard label="Active shares" value={MOCK_STATS.active_shares} hint="Revocable any time" />
        <MetricCard label="Overall risk" value={MOCK_STATS.overall_risk} hint="Rule engine v1" />
      </div>

      <div className="dash-grid">
        <Card title="Risk distribution">
          <RiskBars summary={MOCK_RISK_SUMMARY} />
        </Card>

        <Card title="Recent files">
          <table className="filelist">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Size</th>
                <th>Risk</th>
                <th>Uploaded</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_FILES.slice(0, 5).map((f) => (
                <tr key={f.data_id}>
                  <td className="file-name">{f.filename}</td>
                  <td>{f.category}</td>
                  <td className="file-size tnum">{formatSize(f.size_bytes)}</td>
                  <td><RiskChip score={f.risk_score} /></td>
                  <td className="file-date tnum">{formatDate(f.uploaded_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}

export default DashboardPage;
```

Add to `src/styles/global.css` (append at end):

```css
.page-title {
  font-size: var(--text-2xl);
  font-weight: 700;
  margin-bottom: var(--space-5);
}
```

Wire into `src/App.tsx` — replace the `/vault` route:

```tsx
import DashboardPage from './features/dashboard/DashboardPage';
// ...
<Route path="/vault" element={<DashboardPage />} />
```

**Step 4: Run test to verify it passes**

Run: `npm test -- src/test/dashboard.test.tsx`
Expected: PASS (3 tests).

**Step 5: Verify manually**

Run: `npm run dev` → `http://localhost:5173/vault`
Expected: four metric cards, risk distribution bars in the four bucket colors, recent-files table with risk chips. The 3D layer sits behind everything at low opacity.

**Step 6: Commit**

```bash
git add src/features/dashboard src/App.tsx src/styles/global.css src/test/dashboard.test.tsx
git commit -m "feat: vault dashboard with metrics, risk distribution, recent files"
```

---

## Task 10: Ceremony surface (Recovery Key one-time display)

**Files:**
- Create: `frontend/src/features/ceremony/CeremonyScreen.tsx`
- Create: `frontend/src/features/ceremony/ceremony.css`
- Create: `frontend/src/features/ceremony/RecoveryKeyScreen.tsx`
- Test: `frontend/src/test/ceremony.test.tsx`

**Step 1: Write the failing test**

`src/test/ceremony.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import RecoveryKeyScreen from '../features/ceremony/RecoveryKeyScreen';

describe('RecoveryKeyScreen', () => {
  it('shows the grouped key and explains one-time display', () => {
    render(<RecoveryKeyScreen onDone={vi.fn()} />);
    expect(screen.getByText(/shown exactly once/i)).toBeInTheDocument();
    expect(screen.getByTestId('recovery-key')).toHaveTextContent('ABCD');
  });

  it('locks Continue until the confirmation is checked', async () => {
    const onDone = vi.fn();
    render(<RecoveryKeyScreen onDone={onDone} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).toBeDisabled();

    await userEvent.click(screen.getByRole('checkbox'));
    expect(btn).toBeEnabled();

    await userEvent.click(btn);
    expect(onDone).toHaveBeenCalledOnce();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test -- src/test/ceremony.test.tsx`
Expected: FAIL — modules do not exist.

**Step 3: Implement**

`src/features/ceremony/ceremony.css`:

```css
/* DESIGN.md: crypto ceremonies break the dashboard frame —
   centered card over a dimmed near-black scrim, one primary action. */
.ceremony {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: grid;
  place-items: center;
  background: var(--color-ceremony);
  color: var(--color-ceremony-ink);
  padding: var(--space-5);
}

.ceremony-card {
  width: min(560px, 100%);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: var(--radius-xl);
  padding: var(--space-7) var(--space-6);
  text-align: center;
}

.ceremony-eyebrow {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--color-accent);
  margin-bottom: var(--space-3);
}

.ceremony-title {
  font-size: var(--text-xl);
  font-weight: 700;
  margin-bottom: var(--space-2);
}

.ceremony-note {
  font-size: var(--text-sm);
  color: rgba(245, 241, 232, 0.65);
  margin-bottom: var(--space-5);
}

/* The key: mono, grouped in blocks of 4, generous spacing. Never tiny. */
.recovery-key {
  font-family: var(--font-mono);
  font-size: 1.0625rem;
  letter-spacing: 0.08em;
  line-height: 2;
  word-break: break-all;
  padding: var(--space-5);
  border: 1px dashed rgba(126, 219, 58, 0.4);
  border-radius: var(--radius-lg);
  color: var(--color-accent);
  margin-bottom: var(--space-5);
  user-select: all;
}

.ceremony-confirm {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  text-align: left;
  font-size: var(--text-sm);
  color: rgba(245, 241, 232, 0.85);
  margin-bottom: var(--space-5);
  cursor: pointer;
}

.ceremony-confirm input {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  accent-color: var(--color-accent);
}

.ceremony .btn {
  width: 100%;
}
```

`src/features/ceremony/CeremonyScreen.tsx`:

```tsx
import type { ReactNode } from 'react';
import './ceremony.css';

/** Full-attention ceremony frame: nothing else on screen competes (DESIGN.md). */
export function CeremonyScreen({
  eyebrow,
  title,
  note,
  children,
}: {
  eyebrow: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="ceremony" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ceremony-card">
        <div className="ceremony-eyebrow">{eyebrow}</div>
        <h1 className="ceremony-title">{title}</h1>
        {note && <p className="ceremony-note">{note}</p>}
        {children}
      </div>
    </div>
  );
}

export default CeremonyScreen;
```

`src/features/ceremony/RecoveryKeyScreen.tsx`:

```tsx
import { useMemo, useState } from 'react';
import CeremonyScreen from './CeremonyScreen';

/** Demo key. Real flow generates a 256-bit key client-side (PRD §5.1). */
const DEMO_KEY = '3F9A K7C2 B1E8 44D0 9C6F 27B5 E8A1 5D34 90FE 6B2C 71AD C803 4E92 5F17 B36A D0E8';

export function RecoveryKeyScreen({ onDone }: { onDone: () => void }) {
  const [confirmed, setConfirmed] = useState(false);

  const groups = useMemo(() => DEMO_KEY.split(' '), []);

  return (
    <CeremonyScreen
      eyebrow="Recovery Key"
      title="Write this down now"
      note="This key is shown exactly once and is never stored on the platform. If you lose your passphrase, this is the only way back into your vault."
    >
      <div className="recovery-key" data-testid="recovery-key">
        {groups.join(' ')}
      </div>
      <label className="ceremony-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        I have written down and securely stored my Recovery Key.
      </label>
      <button className="btn btn-primary" disabled={!confirmed} onClick={onDone}>
        Continue
      </button>
    </CeremonyScreen>
  );
}

export default RecoveryKeyScreen;
```

**Step 4: Run test to verify it passes**

Run: `npm test -- src/test/ceremony.test.tsx`
Expected: PASS (2 tests).

**Step 5: Verify manually**

Temporarily render `<RecoveryKeyScreen onDone={() => {}} />` at the `/vault` route, run `npm run dev`, and check: near-black scrim, centered card, lime mono key in groups of 4, Continue disabled until checkbox. Revert the temporary route afterward.

**Step 6: Commit**

```bash
git add src/features/ceremony src/test/ceremony.test.tsx
git commit -m "feat: ceremony surface with one-time Recovery Key display"
```

---

## Task 11: Verification pass + polish sweep

**Files:**
- Modify: any file the sweep flags (expected: minor CSS only)

**Step 1: Run the full gate**

Run: `npm run lint && npm test && npm run build`
Expected: all green. Fix anything flagged before proceeding.

**Step 2: Run the impeccable detector (mechanical design check)**

Run: `node C:\Users\vedan\.agents\skills\impeccable\scripts\detect.mjs --json src/components src/shell src/features`
Expected: JSON report. Address any findings that contradict DESIGN.md (a chip miscolored, a button with no hover state, missing focus-visible). Re-run until clean or findings are explicitly accepted.

**Step 3: Screenshot review (one batched pass)**

Run: `npm run dev`
In a browser, capture at 1440×900 and 375×667: `/vault` and the ceremony screen.
Check against DESIGN.md: black sidebar, off-white canvas, lime used only semantically, readable tables, ceremony scrim. Fix in one batch, re-screenshot once, stop. (Bound verification — no open-ended polish loops.)

**Step 4: Update project docs**

Append to `CONTEXT/TASKS.md` under a new heading `## Design scaffold (T0.5-frontend subset)`:

```markdown
- [x] Design-system scaffold per CONTEXT/DESIGN.md — tokens, primitives, shell, dashboard, ceremony (see CONTEXT/plans/2026-09-23-design-system-scaffold.md)
```

**Step 5: Commit**

```bash
git add -A
git commit -m "chore: polish sweep + docs update for design scaffold"
```

> `git add -A` is acceptable only in this final step because the scaffold is the whole working tree. Use targeted adds everywhere else.

---

## Out of scope (deliberately)

- Real crypto (`/src/crypto`), backend endpoints, auth flows — gated on ADR-002/003 resolution (see `CONTEXT/DECISION.md`).
- Share/consent/audit/admin pages — same primitives, later plan.
- Icon library, command palette, notifications dropdown.
- Chunked encryption, file upload pipeline.

## Definition of done

- `npm run lint`, `npm test`, `npm run build` all green.
- Detector findings addressed or explicitly accepted.
- Every visual value traces to `--token` in `tokens.css`; zero hardcoded hex outside that file (except the demo recovery key string and three test-color assertions).
- Screenshots reviewed at desktop + mobile widths.
- `CONTEXT/TASKS.md` updated.
