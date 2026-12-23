# Design Principles — GLA Canteen v2

Calm, white, minimal operational software inspired by Linear and Notion. Clarity comes from typography and structure, never from decorative chrome.

## 1. Rebrand in One File

All design primitives—colors, Inter typography scale, 4px spacing, radii, hairline borders, soft raised shadow, and motion durations—live in one shared source of truth:

- [`packages/shared/src/design/tokens.ts`](../packages/shared/src/design/tokens.ts)

Both `apps/web` (via `canteenTailwindPreset` + `next/font` Inter) and `apps/mobile` (via `mobileTheme` + `expo-font` Inter) consume directly from this file. Never hardcode hex values or ad-hoc spacing tokens in feature components.

## 2. White Canvas & Calm Surfaces

- **Primary Canvas (`#FFFFFF`)**: Every page and screen starts on pure white. Avoid gray-washed full-screen backgrounds unless separating dense panels.
- **Secondary Surface (`#FAFAFA`)**: Reserved for sidebars, grouped summary cards, and subtle container blocks.
- **Subtle (`#F4F4F5`)**: Reserved for hover states, inactive pill wells, and input tracks.

## 3. Hierarchy via Weight & Size, Not Colour

- Establish visual hierarchy through the defined Inter scale (`11 / 12 / 14 / 16 / 20 / 28`) and weight (`400`, `500`, `600`) rather than spraying brand colors on text.
- Use `text-primary` (`#18181B`) for data and headings, `text-secondary` (`#52525B`) for supporting copy and table labels, and `text-muted` (`#A1A1AA`) for timestamps, hints, and tertiary metadata.
- Every numerical column, KPI, currency figure, quantity, and time duration **must use `tabular-nums`** (`font-variant: tabular-nums`) so numbers align vertically.

## 4. Borders Over Shadows

- Separate cards, list items, table headers, and inputs using **1px hairline borders** (`#E4E4E7`).
- Default elevation is **no shadow** (`shadow-none`).
- Use the single soft `raised` shadow strictly for floating overlays (popovers, dropdown menus, modals, and bottom sheets).

## 5. Single Calm Accent Colour

- Primary brand and interactive focus use one calm accent: deep teal `#0F766E` with soft tint `#F0FDFA`.
- Reserve `accent.solid` for primary CTA buttons, active tab indicators, and focus highlights—never for static decoration.

## 6. Status via Small Soft-Tint Badges

- Convey operational states (`success`, `warning`, `danger`, `info`, `locked`) with compact soft-background pills paired with readable tinted text rather than heavy solid blocks across whole cards:
  - **Locked (`locked`, amber `#FFFBEB` / `#B45309`)**: Distinct from general warnings so managers and admins immediately recognize verified/locked canteens.
  - **Success**: Verified sales, paid payslips, OK stock.
  - **Warning**: Low stock, draft/pending items, snoozed alerts.
  - **Danger**: Critical stock, absences, validation rejections.
  - **Info**: Neutral system notices and read-only metadata.

## 7. Whitespace with Compact Operational Density

- Built on a strict **4px spacing scale** (`4, 8, 12, 16, 20, 24, 32, 40, 48`).
- Radii are restrained (`6px` inputs/controls, `8px` cards/buttons, `12px` modals/sheets, `full` pills).
- **Consistent page padding**: `16px` on mobile, `24px` on web. Keep lists and tables scannable with crisp 8–12px internal gaps while preserving breathing room around sections (`24px`).

## 8. Mandatory Data States (Empty / Loading / Error)

Every data-driven screen, card, or table must implement explicit states using shared primitives:

- **Loading**: Subtle structured placeholder or clean centered indicator preserving layout geometry.
- **Empty**: Plain explanation + direct next action (e.g., reset filters or create item) inside a hairline container.
- **Error**: Crisp soft-danger callout displaying the exact server/database rejection message + a retry action.

## 9. Formatting Standards: INR & Dates

- **Money**: Always render `₹` with Indian numbering grouping (`en-IN`) and `tabular-nums`, e.g., `₹1,24,500.00` (helper: `formatInrMoney()`).
- **Dates**: Format human-facing dates unambiguously as `"21 Dec 2026"` (`DD MMM YYYY`, helper: `formatDisplayDate()`). Keep ISO `YYYY-MM-DD` strictly for API payloads and technical logs.

## 10. Calm Motion

- Standard durations: `120ms` (micro-interactions/presses), `180ms` (dropdowns/tooltips), `240ms` (modals/sheets).
- Single easing curve: `cubic-bezier(0.2, 0, 0, 1)`.
- Use fade and short slide transitions only; **never use bounce or elastic springs**.
