# /design-contract

You are executing the `api-contract-design` skill. Your job is to design or audit the request DTO and response Resource schemas for an endpoint. You produce schema tables, run guardrail checks, and render a binding governance verdict. Do NOT generate implementation code during this command.

## Step 1 — Load Context

Read these before designing anything:
- `docs/architecture-notes.md` — response shape philosophy, inheritance rules, field naming conventions
- Any existing `app/Http/Resources/` files to detect naming patterns and inheritance chains already in use
- Any existing `app/Http/Requests/` files to detect validation patterns already established

Endpoint or contract to design: **$ARGUMENTS**

## Step 2 — Document the Context

State:
- Target endpoint action (e.g., `POST /api/projects/{project}/resources`)
- Whether this introduces a new Resource, modifies an existing one, or establishes an inheritance relationship
- Whether a parent Resource exists that this should extend

## Step 3 — Draft the Schema Tables

**Request DTO — StoreXRequest / UpdateXRequest:**

| Field | Type | Required | Nullable | Default | Example | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `field_name` | ulid/string/boolean/array | true/false | true/false | — or value | `"example"` | Semantic purpose |

**Response Resource — XResource:**

| Field | Type | Nullable | Computed | Inherited From | Example | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | ulid | false | false | — | `"01HXZ..."` | System identifier |

For any computed field, add a note explaining the runtime derivation logic.

## Step 4 — Run Guardrail Checks

Verify every item and state PASS or FAIL:

**ID Strategy:**
- `[ ]` All identifier fields use `ulid` type — no `integer` or `uuid`

**Contract Stability:**
- `[ ]` No existing published field has been renamed, dropped, or had its type changed
- `[ ]` New fields are optional/additive — no breaking changes introduced
- `[ ]` No generic ambiguous field names: `data`, `info`, `payload`, `metadata` used without a strict sub-schema

**Inheritance:**
- `[ ]` Inheritance depth is exactly one level maximum — no grandchild Resources
- `[ ]` No interface, trait, or mixin used at the contract layer

**Frontend Consumption:**
- `[ ]` No nullable chain deeper than one level (e.g., `?object->?field` is a red flag)
- `[ ]` Enum values are readable strings, not raw integers
- `[ ]` Identical data concepts use identical field names across all Resources

**Decoupling:**
- `[ ]` No internal FK columns (e.g., raw `user_id` foreign keys) leaked into the response if they serve no consumer purpose
- `[ ]` No raw `toArray()` or unfiltered Eloquent attributes exposed

## Step 5 — Render the Governance Verdict

```
## API Contract Design: [Endpoint / Action]

### 🌐 Context
- Endpoint: ...
- Scope: New Resource / Modification / Inheritance chain
- Parent Resource (if applicable): ...

### 📥 Request DTO Schema: [RequestName]
[table]

### 📤 Response Resource Schema: [ResourceName]
[table]
[computed field notes]

### 🔍 Guardrail Results
- ID Strategy: ✅/❌
- Contract Stability: ✅/❌
- Inheritance: ✅/❌
- Frontend Consumption: ✅/❌
- Decoupling: ✅/❌

## Final Governance Decision
### [APPROVED | APPROVED WITH CONCERNS | REQUIRES REVISION]
- [Bullet justifications for every concern or violation found]
```
