# Postman UI Design Rules

## Visual Goal
Build a dense, utility-first, developer-oriented interface.
The target feel is Postman-like, not marketing-driven, not airy dashboard design.

## Layout Principles
- Compact spacing
- Clear hierarchy
- Strong panel boundaries
- Minimal decorative noise
- Dense information density
- Scroll inside panels, not the page shell

## Dark Theme
- Assume dark mode by default
- All components must read well against a near-black background
- Avoid light-theme-only contrast assumptions

## Typography
- Use monospace for:
    - URLs
    - HTTP methods
    - JSON
    - header keys and values
    - status codes
- Use sans-serif for general prose and labels

## Sizing Conventions
- Tabs: `h-9`
- Dense inputs: `h-7` or `h-8`
- Small action buttons: `h-7 px-3 text-xs`
- Tree rows: compact, aligned, and consistently padded
- Section labels: uppercase, small, muted, tracked

## Color Semantics
Keep semantic meaning stable across the app.

### Methods
- GET → blue
- POST → green
- PUT → yellow
- PATCH → orange
- DELETE → red

### Status Codes
- 2xx → green
- 3xx → blue
- 4xx → yellow
- 5xx → red

Do not invent new meanings for these colors per feature.

## Layout Shell
- Top bar: fixed height, bordered
- Tab bar: fixed height, bordered
- Sidebar: fixed width, scrollable
- Content area: flexible, no page-level scroll
- Panels: tightly grouped, clearly separated

## Style Constraints
- Use Tailwind classes
- Avoid feature-level CSS files
- Avoid inline styles when Tailwind can express the rule
- Use shadcn/ui for primitives
- Keep surfaces compact and readable