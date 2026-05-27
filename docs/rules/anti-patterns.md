# Anti-Patterns

# Abstraction Resistance

Do not introduce:
- repositories
- query interfaces
- speculative plugin systems
- CQRS
- event sourcing
- unnecessary interfaces

Prefer direct explicit implementations.

---

# Future Preparation Syndrome

Do not implement future-phase systems early.

No speculative extensibility.

---

# Structural Consistency

Prefer consistency with existing codebase patterns over theoretical improvements.

---

# IDE False Positives

Ignore:
- Tailwind unknown at-rules
- createToken() undefined warnings
- Vite path resolution warnings
- README HTML warnings
- composer schema warnings
- markdown annotator noise

---

# shadcn/ui Output Path

If CLI creates:

```text
frontend/@/
````

delete it.

Correct path:

```text
frontend/src/
```

---

# Forbidden Backend Patterns

* controllers touching models
* raw arrays passed to services
* static Eloquent calls
* auth() inside services

---

# Forbidden Frontend Patterns

* Zustand snapshot reads in render
* queryClient singleton usage in components
* duplicated constants
* global instead of globalThis

---

# Forbidden Testing Patterns

* service mocking
* indirect component coverage
* MSW delay() for in-flight assertions
* partial regression coverage