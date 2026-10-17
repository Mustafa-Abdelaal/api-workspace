---
name: migration-and-model
description: Migration and Eloquent model rules for this repo — ULID PK/FKs, after() before constrained(), string-backed enums, explicit $fillable, symmetric down(). Use when creating or modifying any migration or model.
---

# Skill: migration-and-model

## When to Use
Creating or modifying database migrations or Eloquent models.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. Rules in these files are authoritative and override any inline guidance in this skill.

- `docs/rules/laravel-12.md` — BaseULIDModel, migration column ordering, new-expression chaining
- `docs/rules/architecture.md` — ULID strategy, domain model

## Minimum Rules (fallback if files unavailable)
- Primary key: `$table->ulid('id')->primary()` + `HasUlids` trait on model
- Foreign keys: `$table->foreignUlid()`. Nullable FK requires inline justification comment.
- Enums: `$table->string()` only — never `$table->enum()`. Cast to backed Enum in model `$casts`.
- Explicit `$fillable` on model. `$guarded = []` is forbidden.
- `down()` must be perfectly symmetric and non-destructive.

## Gotchas
- `after()` must appear before `constrained()` — see `docs/rules/laravel-12.md`
- All models extend `BaseULIDModel` except `User` and `PersonalAccessToken`
- Assign `new ModelResource($model)` to a variable before chaining `.response()` (PHP 8.3)
- Never drop or rename active columns without explicit approval

## Canonical Patterns

**Migration**
```php
return new class extends Migration {
    public function up(): void
    {
        Schema::create('fields', function (Blueprint $table) {
            $table->ulid('id')->primary();
            // Nullable: endpoint request bodies can optionally be decoupled from a named DTO
            $table->foreignUlid('endpoint_id')->nullable()->after('id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type');          // Cast to FieldType backed Enum in model
            $table->boolean('is_required')->default(true);
            $table->boolean('is_nullable')->default(false);
            $table->text('description')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fields');
    }
};
```

**Model**
```php
class Field extends BaseULIDModel
{
    use HasUlids;

    protected $fillable = ['endpoint_id', 'name', 'type', 'is_required', 'is_nullable', 'description'];

    protected $casts = [
        'type'        => FieldType::class,
        'is_required' => 'boolean',
        'is_nullable' => 'boolean',
    ];

    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }
}
```

## Verification Checklist
- `[ ]` `$table->ulid('id')->primary()` + `HasUlids` on model
- `[ ]` All FKs use `$table->foreignUlid()`; `after()` before `constrained()`
- `[ ]` Nullable FKs have inline justification comment
- `[ ]` Enums: `$table->string()` + model `$casts` (no `$table->enum()`)
- `[ ]` Explicit `$fillable` present; no `$guarded = []`
- `[ ]` All relationships declare return types (`: BelongsTo`, `: HasMany`, etc.)
- `[ ]` `down()` is non-destructive and exactly symmetric
- `[ ]` Pre-flight: `docker compose exec app php artisan migrate --pretend`
- `[ ]` Round-trip on the dev DB: `migrate`, then `docker compose exec -T app php artisan migrate:rollback --step=N` (N = your new migrations) **as its own Bash call**, then `migrate` again. `.claude/hooks/guard.sh` runs that rollback without approval only in exactly that standalone form (an optional `| tail -N` is fine) and only while every migration it undoes is uncommitted. Anything else asks the user and stalls an unattended run: no `--step`, extra options (including `--env=testing`, which still hits the dev DB in this container), a chained or looped second command, or reaching a committed migration.
