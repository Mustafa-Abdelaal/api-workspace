# Skill: api-contract-design

## Purpose

Design, analyze, and audit request DTO and response Resource schemas. Enforces the platform's core differentiator: preventing schema drift, establishing a common team vocabulary, ensuring frontend/mobile readiness, and treating contracts as semantic specifications rather than raw ORM/database reflections.

## When to Use

* When defining a new API request validation signature (DTO) or response layout (Resource).
* When establishing single-inheritance relationships between Resource schemas.
* When performing structural modifications to an existing public API interface.

---

## Contract Core Guardrails

### 1. ID Strategy (Strictly ULIDs)

* All identifier fields (`id`, `project_id`, `user_id`, etc.) must utilize the **ulid** data type.
* Do **NOT** use `uuid` or `integer` types for database-backed identifiers.

### 2. Response Shape Philosophy

* **Decouple from DB:** Response resources model API semantics, not MySQL table schemas. Do not leak internal persistence, pivot structures, or optimization quirks to the client.
* **First-Class Computations:** Computed, runtime-derived fields are highly encouraged for clarity and must be explicitly declared.

### 3. Contract Stability & Evolution Guidance

* **Additive Over Breaking:** Prefer adding new optional keys over modifying or renaming existing fields.
* **Immutable Meanings:** Never silently repurpose or change the underlying data type or semantic meaning of an active field.
* **Breaking Actions:** Renaming keys, converting a required field to optional (or vice versa), and changing Enum options are breaking changes—flag these explicitly.
* **Avoid Ambiguity:** Completely ban generic field names like `data`, `info`, `payload`, or `metadata` unless paired with a strict sub-schema.

### 4. Semantic Consistency & Frontend Consumption Checks

* **Universal Naming:** Ensure identical data concepts use identical naming across the entire system (e.g., if a user ID is `user_id` in one resource, do not call it `owner_id` or `buyer_id` in another without strict structural justification).
* **Consumer Empathy:** Evaluate if the structure is annoying to map to a TypeScript interface or Swift struct. Keep nested arrays uniformly typed, minimize excessive nullability chains, and ensure Enum values are readable strings.

---

## Execution Steps

### 1. Document the Context

State the targeted endpoint action (e.g., `PUT /api/endpoints/{id}`), the current implementation layer being evaluated, and whether it inherits properties from an upstream parent contract.

### 2. Formulate the Schema Layouts

Draft or evaluate the fields using the precise, scannable markdown tables detailed below.

### 3. Run Guardrail Cross-Checks

Verify the fields against the Stability, Evolution, and Frontend Consumption constraints.

### 4. Render a Binding Verdict

Conclude the process by asserting an absolute governance judgment (**APPROVED**, **APPROVED WITH CONCERNS**, or **REQUIRES REVISION**) accompanied by bulleted structural justifications.

---

## Output Format

```markdown
## API Contract Design: [Endpoint Name/Action]

### 🌐 Context & Intent
- **Endpoint:** `POST /api/projects/{project}/resources`
- **Focus:** `StoreResourceRequest` (DTO) & `ResourceDetailResponse` (Resource)
- **Inheritance Pattern:** `ResourceDetailResponse` extends `BaseSchemaResource`

### 📥 Request DTO Schema: StoreResourceRequest

| Field | Type | Required | Nullable | Default | Example | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `name` | string | true | false | — | `"BuyerResource"` | Unique semantic designation of the schema. |
| `parent_id` | ulid | false | true | `null` | `"01H7X1N...` | Parent resource ID if establishing an inheritance chain. |
| `fields` | array | true | false | — | `[...]` | Collection of field sub-objects defining the contract. |

### 📤 Response Resource Schema: ResourceDetailResponse

| Field | Type | Nullable | Computed | Inherited From | Example | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | ulid | false | false | `BaseSchemaResource` | `"01H7X1M...` | System identifier. |
| `name` | string | false | false | `BaseSchemaResource` | `"BuyerResource"` | Semantic designation. |
| `is_extended` | boolean | false | true | — | `true` | Evaluates true if `parent_id` is present. |

* **Computation Note (`is_extended`):** Derived dynamically at runtime by evaluating `!is_null($this->parent_id)`.

---

### 🔍 Architectural Consistency Reviews

#### Contract Stability & Evolution Review
- **Stability Pass:** ✅ Confirmed. No existing fields were renamed or deleted. The structure introduces additive fields only.
- **Ambiguity Guard:** ✅ Checked. No loose `data` wrappers are utilized.

#### Semantic & Frontend Review
- **Consistency Match:** ✅ `parent_id` and `id` adhere strictly to project-wide `ulid` type configurations.
- **Consumption Score:** ✅ High compatibility. Avoids structural type nesting deeper than 2 layers, providing clean conversion to TypeScript.

---

## Final Governance Decision

### ❌ REQUIRES REVISION

#### Core Justifications:
- 🛑 **ID Strategy Violation:** The `parent_id` field in the draft documentation used a standard string representation example instead of a strict `ulid` formatting example.
- 🛑 **Missing Semantic Type Validation:** The `fields` payload array lacks an explicit child object sub-schema layout specification.
- 🛑 **Contract Drift Risk:** The field `is_extended` lacks a corresponding automated test-coverage mapping requirement in the tracking index.

```