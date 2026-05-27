# Testing Rules

# Backend Testing

- Prefer Feature tests
- Real database only
- Use RefreshDatabase
- No service mocking

Every endpoint requires:
- happy path
- 401
- 403
- 422

---

# Frontend Testing

# One Test File Per Component

Every logical component requires:
- matching `.test.tsx`

No exceptions.

---

# Controlled Promise Pattern

Never use MSW `delay()` for in-flight state testing.

Use controlled promises.

Pattern:
1. trigger request
2. assert loading state
3. manually resolve
4. wait for completion

---

# State Transition Coverage

Every local state transition requires tests.

Examples:
- expand/collapse
- modal open/close
- selection changes

---

# Multi-State Regression Guards

Explicit tests required ensuring:
- one entity activation does not collapse/reset another

---

# Cache Reactivity Tests

Verify live cache subscriptions via:
- `setQueryData()`
- Zustand state mutation

---

# Guard Condition Coverage

Every guard requires:
- blocked-path test
- allowed-path test

Especially:
- loading guards
- null guards
- re-entrant protection

---

# Shared-Set Coverage

Every member of a shared Set/array requires explicit tests.

Example:
- POST
- PUT
- PATCH

all individually tested.

---

# Whitespace Edge Cases

Whenever code uses:

```ts
value.trim() === ''
````

tests must include:

* empty string
* whitespace-only string

---

# Type Contract Synchronization

Backend resource changes require:

1. Resource update
2. TS interface update
3. MSW mock update
4. consumer update

All atomic together.

````