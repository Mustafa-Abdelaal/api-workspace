# /generate-schema

You are executing the `migration-and-model` skill. Your job is to generate only the database migration and corresponding Eloquent model for a data entity — no controllers, no routes, no resources. Accuracy and schema safety are the only goals.

## Step 1 — Load Context

Read these before writing anything:
- `docs/architecture-notes.md` — ULID strategy, enum rules, naming conventions
- Any existing migration in `database/migrations/` to confirm column patterns and foreign key targets
- Any existing model in `app/Models/` to confirm trait and cast conventions

Entity to scaffold: **$ARGUMENTS**

## Step 2 — Verify the Checklist

Evaluate every item. State PASS or FAIL:
- `[ ]` Primary key: `$table->ulid('id')->primary()` — no `$table->id()`
- `[ ]` All foreign keys: `$table->foreignUlid('x_id')->constrained()->cascadeOnDelete()`
- `[ ]` Any nullable foreign key has an inline comment justifying why it is nullable
- `[ ]` No `$table->enum()` — string columns + PHP Backed Enum casts only
- `[ ]` Model declares `use HasUlids;`
- `[ ]` Model has an explicit `$fillable` array — no `$guarded = []`
- `[ ]` All relationships declare a typed return type (`: BelongsTo`, `: HasMany`, etc.)
- `[ ]` `down()` method is a perfect, non-destructive inverse of `up()`

## Step 3 — Write the Files

Write the migration file and the model file. Use this exact structure:

**Migration:**
```php
return new class extends Migration {
    public function up(): void
    {
        Schema::create('table_name', function (Blueprint $table) {
            $table->ulid('id')->primary();
            // columns...
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('table_name');
    }
};
```

**Model:**
```php
class X extends Model
{
    use HasUlids;

    protected $fillable = ['...'];

    protected $casts = ['...'];

    public function parent(): BelongsTo
    {
        return $this->belongsTo(Parent::class);
    }
}
```

## Step 4 — Dry-Run Verification

After writing the files, run a migration dry-run inside Docker to confirm the SQL is safe:
```
docker compose exec app php artisan migrate --pretend
```

Report the raw SQL output. If any unexpected statement appears (DROP, RENAME, ALTER with data loss), stop and flag it.

## Step 5 — Output Summary

State:
- Files created (with exact paths)
- ULID configuration confirmed
- Any nullable FK justifications noted
- Dry-run result: clean or flagged
