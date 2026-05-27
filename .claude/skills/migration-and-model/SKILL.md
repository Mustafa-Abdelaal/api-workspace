# Skill: migration-and-model

## Purpose

Enforce structural accuracy when creating or modifying Laravel migrations and Eloquent models. Guarantees absolute schema safety, explicit data casting, data integrity, and strict adherence to the project's **ULID identifier strategy**.

## When to Use

* When creating a new database table.
* When modifying an existing database schema.
* When fixing model-level casting or database-relationship bugs.

## Core Rules & Architecture Guardrails

### 1. ID Strategy (Strictly ULIDs)

This project uses **ULIDs** (Universally Unique Lexicographically Sortable Identifiers) for all primary and foreign keys.

* **Do NOT** use auto-incrementing integer IDs (`$table->id()`) or UUIDs.
* Migrations must use `$table->ulid('id')->primary()` for tables and `$table->foreignUlid('column_name')` for relationships.
* Models must include `use HasUlids;` to handle automatic generation.

### 2. Data Integrity Rules

* **Database Level:** Enforce database constraints for structural integrity (foreign keys, `cascadeOnDelete()`, defaults).
* **Application Level:** Enforce business semantics and formatting via validation rules and casting.
* **Foreign Keys:** Nullable foreign keys require explicit justification in the implementation notes.
* **Enums:** Never use database-level Enums (`$table->enum()`). Use standard string columns (`$table->string()`) combined with application-level backed PHP Enum casts.

### 3. Migration Safety (Zero-Destruction)

* **Avoid Destructive Changes:** Never deploy silent column renames, irreversible data modifications, or drop active columns without explicit approval.
* **Rollback Safety:** Every `up()` method must have a perfectly symmetric `down()` method that restores the state exactly.

---

## Output Format & Implementation Pattern

### ⚙️ Database Migration

```php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('fields', function (Blueprint $table) {
            $table->ulid('id')->primary();
            // Justification for nullable: Endpoint request bodies can optionally be decoupled from a named DTO
            $table->foreignUlid('endpoint_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type'); // Handled by FieldType Backed Enum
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

### 🧠 Eloquent Model

```php
namespace App\Models;

use App\Enums\FieldType;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string|null $endpoint_id
 * @property string $name
 * @property FieldType $type
 * @property bool $is_required
 * @property bool $is_nullable
 * @property string|null $description
 */
class Field extends Model
{
    use HasUlids;

    protected $fillable = [
        'endpoint_id',
        'name',
        'type',
        'is_required',
        'is_nullable',
        'description',
    ];

    protected $casts = [
        'type' => FieldType::class,
        'is_required' => 'boolean',
        'is_nullable' => 'boolean',
    ];

    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }
}

```

---

## Verification Checklist

Claude must evaluate and pass every single checkbox item before generating code:

* `[ ]` Primary key utilizes `$table->ulid('id')->primary()` and the model uses the `HasUlids` trait.
* `[ ]` Foreign keys utilize explicit `$table->foreignUlid()` structures.
* `[ ]` Any nullable foreign key contains an inline code comment justifying its optional nature.
* `[ ]` All system enums use `$table->string()` migrations paired with model `$casts`.
* `[ ]` Model has an explicit `$fillable` array. Blanket `$guarded = []` is banned.
* `[ ]` All model relationships declare native PHP return types (e.g., `: BelongsTo`).
* `[ ]` The migration has a fully non-destructive and perfectly functional `down()` method.
* `[ ]` Pre-flight verification completed: `php artisan migrate --pretend` prints safe, expected raw SQL.