# Frontend Testing Rules

## Test Goal
Test user-visible behavior and integration boundaries, not implementation details.

## What to Test
- Query hooks through mocked network behavior
- Mutation success and failure states
- Loading, empty, and error UI states
- Conditional rendering
- User interactions that change state or trigger mutations
- Route-level composition when it matters

## What Not to Test
- Internal hook implementation details
- Private helper internals when their behavior is already covered elsewhere
- Styling minutiae
- Snapshot noise without clear value

## Preferred Strategy
- Unit test pure helpers and small logic functions
- Component test meaningful UI behavior
- Use integration tests for feature slices with server data
- Use E2E only for flows that cross multiple layers

## Mocking Rules
- Mock server responses, not TanStack Query internals
- Keep fixtures small and realistic
- Prefer domain-shaped fixtures that mirror backend resources

## Test Coverage Priorities
1. Core user flows
2. Error handling
3. Empty states
4. Disabled / loading states
5. Edge cases around state boundaries

## Writing Rules
- Keep tests focused
- One behavior per test where practical
- Use descriptive names that read like scenarios
- Avoid brittle selectors when accessible queries are available