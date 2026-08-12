---
name: feature-development
description: Autonomous, Graphify-first workflow for building something net-new (entity, workflow/status transition, listing, endpoint) in the iSupply Wms app. Classify the shape (catalog edit-only / CRUD / workflow), find the analogue via the graph, then implement enum→migration→model→DTO→service→controller→pages→tests against the isupply rule IDs. Composes with new-feature and project-simple-crud.
---

# Skill: Feature Development Workflow

Optimized for autonomous agents. Graphify-first. Minimal reads. No exploration beyond what the task needs.

> iSupply **Wms** — single-database Laravel 13 + Inertia/React + Filament modular monolith.
> **No multi-tenancy, no Landlord/Tenant split, no Kafka.** One `app/`, one DB connection.
>
> This skill is the autonomous, Graphify-first variant. For an interactive, branch-kickoff walkthrough
> use the **`new-feature`** skill; for a step-by-step CRUD scaffold use **`project-simple-crud`**. They
> compose — start here when you already know the feature and want to move fast.

---

## When To Use

You're building something net-new: a new domain entity, a new workflow / status transition, a new
listing, or a new endpoint. The code does not exist yet or is only partially scaffolded.

Do not use this skill for:
- Fixing broken behaviour in existing code → `bugfix` (or `diagnose` for hard bugs)
- Restructuring without behaviour change → `refactor`
- Scoping/estimating a story before sprint → `refinement`

---

## Required Context

Load only what matches your feature. Do not pre-load everything.

| Feature touches | Load first |
|-----------------|-----------|
| Any new code | `.claude/skills/isupply-coding-style-and-structure/SKILL.md` — layer rules + examples |
| Avoiding previously-flagged mistakes | `.claude/skills/isupply-pr-review-rules/SKILL.md` — rule IDs |
| Where files live, namespaces | `docs/architecture.md` |
| A recorded decision | `docs/adr/` |
| A full CRUD scaffold (controller → resource → JSX → tests) | `.claude/skills/project-simple-crud/SKILL.md` |
| Inertia/React pages, forms, navigation | `inertia-react-development` skill |
| Catalog/masterfile entities (Product, Manufacturer, Unit) | masterfile rules **M1–M3** (catalog is **edit-only locally**) |

**Never load all docs upfront.** Classify the feature, then load only the matching authority.

---

## Discovery Workflow

### Orientation Phase

**Step 1 — Classify the feature:**
- Is it a catalog/masterfile entity? Then it is **edit-only locally** — no Create page, no `store()`,
  `Route::resource(...)->except(['create','store'])`, editable surface usually just `is_active` (M2).
  Never `Str::ulid()` a `masterfile_id` locally (M1).
- Is it a workflow / status transition (accept, cancel, return)? That's a **Business Service** with a
  single public `handle()` — one Business Service per transition (L7).
- Is it plain CRUD on an app-owned entity? Controller → FormRequest → DTO → CrudService → Model.

**Step 2 — Name it with the project's vocabulary.** Match existing entity names exactly:
```
PurchaseOrder · PurchaseOrderItem · PurchaseInvoice · PurchaseInvoiceItem
PurchaseInvoiceReturn · PurchaseInvoiceReturnItem · StockMovement
Product · ProductForm · Manufacturer · Unit · Warehouse
```

**Stop here.** Do not read source files yet.

---

### Graphify Phase

Before reading any source file.

> **No `graphify-out/`?** Build it once with `/graphify app --no-viz`, or skip and use targeted grep below.

**Step 1 — Query the feature domain to find the analogue (your reference implementation):**
```bash
graphify query "purchase invoice return"
graphify query "purchase order workflow"
graphify query "product catalog edit"
```

**Step 2 — Find the nearest existing service:**
```bash
graphify query "PurchaseInvoiceReturnService"
graphify query "CatalogCrudService"
```

**Step 3 — Trace the analogue's call chain to see where CRUD ends and business logic begins:**
```bash
graphify path "PurchaseInvoiceController" "PurchaseInvoice"
graphify path "CreatePurchaseInvoiceService" "PurchaseInvoiceItem"
```

**When Graphify is insufficient:** targeted grep, specific symbol — not a directory sweep:
```bash
grep -rln "class.*CrudService" app/Services/CrudServices --include="*.php" | head
grep -rln "function handle" app/Services/BusinessServices --include="*.php" | head
```

---

### Code Investigation Phase

After Graphify gives a shortlist (3–5 files max):

**1. Pick the analogue** — the closest existing feature in the same shape. Building `PurchaseInvoiceReturn`?
The analogue is `PurchaseInvoice`. Read the analogue's Model, CrudService, BusinessService, DTO, Controller,
FormRequests, API Resource, and Inertia pages — that quartet is your template.

**2. Confirm the service split** (`isupply-coding-style-and-structure`):

| What it does | Where it goes |
|---|---|
| Create/update/delete a single model + DB-integrity validation (`$dto->validate()`) | `app/Services/CrudServices/{Entity}Service.php` |
| Multi-entity workflow / status transition / side effects (stock, totals) | `app/Services/BusinessServices/{Entity}/{Transition}Service.php` (single public `handle()`) |

A CRUD service touches **only its own model** — to read/validate another entity, call that entity's
service (L4, L6). State transitions are their own Business Service, not methods on the CRUD service (L7).

**Stop here.** Once you can state the exact file list to create and the analogue you'll follow, start writing.

---

### Change Phase

Implement in this order; finish each file before the next.

#### Step 1 — Enum (if the feature has a finite status set)
```php
<?php

declare(strict_types=1);

namespace App\Enums;

enum PurchaseInvoiceReturnStatus: string
{
    case Draft = 'draft';
    case Posted = 'posted';
    case Cancelled = 'cancelled';
}
```
TitleCase keys, snake_case string values matching the DB. Provide a `map()` /`options()` helper with the
idiomatic `array_column(self::cases(), 'value', 'name')` rather than a hand-rolled loop (G2). Enums live in `app/Enums`.

#### Step 2 — Migration
```bash
vendor/bin/sail artisan make:migration create_purchase_invoice_returns_table
```
- Single connection — no `Schema::connection(...)`.
- Store enum values as strings.
- Add `$table->index(...)` on every FK and frequently-filtered column — `foreignId()` does not always
  give the index your queries need (DB1).
- `created_by`: `$table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete()` (S3).
- `masterfile_id` (catalog only): `$table->ulid('masterfile_id')->nullable()->unique()` (M3).
- `softDeletes()` for entities that own restricted FKs (S1).

#### Step 3 — Model
```php
class PurchaseInvoiceReturn extends Model
{
    use SoftDeletes;

    protected $fillable = ['purchase_invoice_id', 'status', 'notes', 'created_by'];

    protected $casts = [
        'status' => PurchaseInvoiceReturnStatus::class,
        'created_at' => 'datetime',
        'created_by' => 'integer',
    ];

    public function purchaseInvoice(): BelongsTo { return $this->belongsTo(PurchaseInvoice::class); }
    public function items(): HasMany { return $this->hasMany(PurchaseInvoiceReturnItem::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
```
Relationships, scopes, casts only — no business logic. Explicit return type on every relation method.
Translatable columns use Spatie `HasTranslations` directly — no custom wrapper (T1).

#### Step 4 — DTO
Constructor property promotion, typed props, `fromRequest`/`fromArray(): self`, `toArray()`, `rules()`.
A DTO is the single source of truth for the **full** domain shape (D4). The update path fills only the
editable subset explicitly — never `$model->fill($dto->toArray())` for a partial DTO, it null-stomps
masterfile columns. `created_by` is create-only — keep it out of the update DTO/path (D5). No DB access in DTO methods (D1).

#### Step 5 — CrudService
The **only** place for DB-integrity validation, via `$dto->validate()` then private
`validateBeforeCreate/Update/Delete` (L3). Query through `$this->getQuery()` — including bulk writes
(`->insert()`/`->upsert()`), never `Model::` statically (Q10, Q11). Stays inside its own model (L4, L6).

#### Step 6 — BusinessService (for workflows)
Single public `handle()`. Inject the per-entity CRUD services; orchestrate them + Filters. Throw domain
exceptions, not `abort()`. Reconcile child collections in place (update/insert/delete) — never
delete-all-then-reinsert (Q8). Batch any per-row check with one `whereIn` (Q9).

#### Step 7 — Controller + FormRequest + API Resource
- Controller is a bridge only: request → service → response. No filter assembly or array-shaping (L1).
- FormRequest does authorization (`$this->user()->can(PermissionEnum::FOO->value)`) + basic input
  validation only — no `exists`/`unique` (L2).
- Service returns the model/paginator; the Controller wraps in an Eloquent API Resource (L5, A1).
  Inertia singleton uses `(new FooResource($model))->resolve()`; lists use `FooResource::collection($paginator)`.
- Route: `Route::resource(...)->except('show')` (or `->except(['create','store'])` for catalog) (R1);
  redirect after destroy with an explicit `route('foos.index')` (R3).
- New `PermissionEnum` cases auto-seed via `PermissionService::seedPermissions()` (AZ2).

#### Step 8 — Inertia/React pages
Follow `inertia-react-development` + `metronic-module`. Every string through `t()` (I2); permission checks
through `usePermissions()` (FA1); in-app nav via Inertia `<Link>` (FN1); enum dropdowns via a shared
options array + dedicated component (FC1); index tables show `record.id` + `created_at` (UX1). Add Arabic
alongside English lang keys in the **same** change (I1).

#### Step 9 — Tests
Feature tests with factories. The 4-actor permission matrix per route (superadmin / admin-with-perm /
admin-without-perm / unauthenticated) using the `SetupAdmins` trait (TS2, TS3). Don't add
`Gate::before(fn () => true)` — test real authz (TS1). Translatable JSON via
`assertDatabaseHas('foos', ['name->en' => '…'])` (TS5).

---

### Validation Phase

**You do not run tests, linters, or the formatter — the user does.** Review your diff:
```bash
git diff --stat && git diff
```
Run the final-audit table from `isupply-pr-review-rules` and mark each touched ID. Then tell the user:
```bash
vendor/bin/sail artisan test --compact --filter=<FeatureTest>
vendor/bin/sail artisan migrate            # if migrations were added
vendor/bin/sail bin pint --dirty
```

---

## Common Failure Modes

**Reading source files before Graphify.** Token waste — query the scoped subgraph first.

**Domain logic in the CrudService.** A `calculateTotal()` or state-machine check inside a CrudService is
invisible to tests and the BusinessService. Move it to a Business Service (L7).

**Creating a Create page for a catalog entity.** Masterfile entities are edit-only locally (M2). No Create UI, no `store()`.

**Inventing a `masterfile_id`.** Never `Str::ulid()` it locally — that's masterfile-sync's job (M1).

---

## Stop Conditions

Start writing when you can answer all four:

1. **Shape**: "This is a catalog edit-only entity / a CRUD entity / a workflow transition."
2. **File list**: exact paths for enum, migration, model, DTO, CrudService, BusinessService, Controller, FormRequest(s), API Resource, Inertia pages, tests.
3. **Analogue**: "The nearest existing feature is `<Name>`; I'll mirror its structure."
4. **Vocabulary confirmed**: all class names use the project's canonical entity names.

If you can't answer all four after Graphify + 3–4 files, state what's missing and ask. No broad directory sweeps.
