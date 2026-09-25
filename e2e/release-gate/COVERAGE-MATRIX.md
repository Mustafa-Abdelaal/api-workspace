# Release-Gate Coverage Matrix

Maps every test to the Phase 3 DOD item it protects. A DOD item with zero tests
in this table **blocks phase completion**.

## Legend

| Symbol | Meaning                                           |
|--------|---------------------------------------------------|
| ✅      | Directly verified by a failing/passing assertion  |
| 🔬     | Indirectly covered via API-level assertion        |
| ⚠️     | Partially covered; unit tests carry the remainder |

---

## auth.spec.ts

| Test                                           | DOD / Requirement               |
|------------------------------------------------|---------------------------------|
| successful registration redirects to workspace | Auth gate — register flow       |
| duplicate email shows validation error         | Auth gate — 422 validation      |
| mismatched passwords shows validation error    | Auth gate — 422 validation      |
| valid credentials redirect to workspace        | Auth gate — login flow          |
| wrong password shows error                     | Auth gate — invalid credentials |
| unknown email shows error                      | Auth gate — invalid credentials |
| authenticated user redirected away from /login | GuestGuard works correctly      |
| logout clears session and redirects            | Auth gate — logout flow         |
| unauthenticated /workspace redirects to login  | ProtectedRoute gate             |

---

## projects.spec.ts

| Test                                     | DOD / Requirement                        |
|------------------------------------------|------------------------------------------|
| creates project via inline form          | Phase 2 DOD — project CRUD               |
| Escape cancels creation                  | No orphan rows in UI                     |
| renames project via sidebar              | Phase 2 DOD — project rename             |
| deletes project and removes from sidebar | Phase 2 DOD — project delete             |
| project survives page refresh            | Phase 2 DOD — TanStack Query persistence |
| selected project shown after reload      | State Layer Sanity                       |

---

## folders.spec.ts

| Test                                         | DOD / Requirement                             |
|----------------------------------------------|-----------------------------------------------|
| root folder appears in project tree          | **Folder Tree Renders** (DOD §1)              |
| sub-folder appears nested under parent       | **Folder Tree Renders** — two-level hierarchy |
| renaming a folder updates its label          | Folder UI — inline rename                     |
| deleting folder moves endpoints to root      | **Folder Cascade Safe** (DOD §3)              |
| endpoint assigned to folder appears under it | **Folder Tree Renders** — grouped endpoints   |
| API accepts 20 levels, rejects a 21st (422)  | **Depth Guard Enforced** (DOD §2) 🔬          |
| drop-band indicator follows the pointer      | Folder drag — preview matches the drop band   |

---

## examples.spec.ts

| Test                                           | DOD / Requirement                            |
|------------------------------------------------|----------------------------------------------|
| creates example and appears in list            | **Examples Persist** (DOD §4)                |
| pre-seeded example visible after navigation    | **Examples Persist** — TanStack Query reload |
| deletes example and disappears from list       | **Examples Persist** — delete round-trip     |
| opening example (own tab) seeds panel, no request fired | **Example Populates Panel** (DOD §5)         |
| save-as creates new example with response data | **Save as Example Flow** (DOD §6)            |

---

## variables.spec.ts

| Test                                         | DOD / Requirement                        |
|----------------------------------------------|------------------------------------------|
| add/remove global variable via panel         | Global variable management               |
| env variable seeded via API visible in Project tab | Project variable persistence             |
| env variable survives page refresh           | **State Layer Sanity** — TanStack Query  |
| {{variable}} in URL resolved before dispatch | **Interpolation Reliability** (DOD §9)   |
| env variable shadows project variable        | **Hierarchical Overrides Pass** (DOD §7) |

---

## environments.spec.ts

| Test                                                              | DOD / Requirement                                |
|-------------------------------------------------------------------|--------------------------------------------------|
| creates environment via panel                                     | Environment management                           |
| creates via + Add Environment button                              | Environment UI creation                          |
| renames environment inline                                        | Environment rename                               |
| activating env shows in topbar selector                           | Environment switch UX                            |
| switching envs updates topbar                                     | **Hierarchical Overrides Pass** (DOD §7)         |
| active environment restored after reload                          | **State Layer Sanity** — localStorage            |
| deleting env removes from panel                                   | Environment delete                               |
| active environment and {{base_url}} chip survive /profile nav     | **Phase 5.7 §1d** — env persistence regression  |

---

## execution.spec.ts

| Test                                          | DOD / Requirement                         |
|-----------------------------------------------|-------------------------------------------|
| GET request executes and shows 200            | **Zero-Leak Execution** (DOD §8)          |
| POST request with body executes and shows 200 | **Zero-Leak Execution**                   |
| PUT request executes and shows response       | **Zero-Leak Execution**                   |
| PATCH request executes and shows response     | **Zero-Leak Execution**                   |
| DELETE request executes and shows response    | **Zero-Leak Execution**                   |
| custom headers included in dispatched request | Header forwarding                         |
| no execution request routed through Laravel   | **Zero-Leak Execution** — direct flight ✅ |

---

## chaining.spec.ts

| Test                                         | DOD / Requirement                       |
|----------------------------------------------|-----------------------------------------|
| add extraction rule appears in scripts panel | Chaining UI setup                       |
| configure env / project / global scope       | Sequential Chaining Handlers            |
| remove extraction rule                       | Chaining rule management                |
| extracts value → writes to env variable      | **Chaining Lifecycle Test** (DOD §10)   |
| extracts value → writes to global scope      | Lightweight Post-Request Hooks          |
| extracts token → subsequent request uses it  | **Chaining Lifecycle Test** (DOD §10) ✅ |
| invalid path does not crash app              | Graceful degradation                    |

---

## drift-detection.spec.ts

| Test                                         | DOD / Requirement                                   |
|----------------------------------------------|-----------------------------------------------------|
| missing required field triggers warning      | **Drift Detection Accuracy** (DOD §11) ✅            |
| type mismatch triggers warning               | **Drift Detection Accuracy**                        |
| enum breach triggers warning                 | **Drift Detection Accuracy**                        |
| nullable violation *(covered by unit tests)* | **Drift Detection Accuracy** ⚠️                     |
| valid payload shows no warnings              | **Drift Detection Accuracy** — false-positive guard |

---

## permissions.spec.ts

| Test                                      | DOD / Requirement                                  |
|-------------------------------------------|----------------------------------------------------|
| user B cannot read user A project (404)   | Cross-tenant isolation — hide-existence pattern 🔬 |
| user B cannot list user A endpoints (404) | Cross-tenant isolation                             |
| user B cannot delete user A project (404) | Cross-tenant isolation                             |
| unauthenticated request returns 401       | 4-tier coverage — 401 Unauth                       |
| owner can delete their own project        | ProjectRole::owner — full control                  |
| owner can add a member                    | ProjectRole::owner — member management             |
| backend member can read endpoints         | ProjectRole::backend                               |
| backend member cannot delete project      | ProjectRole::backend — scope boundary              |
| frontend member can read endpoints        | ProjectRole::frontend                              |
| frontend member can create examples       | ProjectRole::frontend — example creation           |
| qa member can read endpoints              | ProjectRole::qa                                    |
| qa member cannot add members              | ProjectRole::qa — scope boundary                   |

---

## Phase 3 DOD Checklist → Test Coverage

| DOD Item                    | Covered By                                                |
|-----------------------------|-----------------------------------------------------------|
| Folder Tree Renders         | folders.spec.ts                                           |
| Depth Guard Enforced        | folders.spec.ts (API assertion)                           |
| Folder Cascade Safe         | folders.spec.ts                                           |
| Examples Persist            | examples.spec.ts                                          |
| Example Populates Panel     | examples.spec.ts                                          |
| Save as Example Flow        | examples.spec.ts                                          |
| Hierarchical Overrides Pass | variables.spec.ts, environments.spec.ts                   |
| Zero-Leak Execution         | execution.spec.ts                                         |
| Interpolation Reliability   | variables.spec.ts                                         |
| Chaining Lifecycle Test     | chaining.spec.ts                                          |
| Drift Detection Accuracy    | drift-detection.spec.ts                                   |
| State Layer Sanity          | projects.spec.ts, environments.spec.ts, variables.spec.ts |
