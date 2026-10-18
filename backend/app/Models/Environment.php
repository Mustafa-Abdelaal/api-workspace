<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Database\Factories\EnvironmentFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Carbon;

/**
 * @property Carbon|null $last_pushed_at When a personal push last landed in this local
 *                                       environment (ADR 037 §4); null on a shared one.
 * @property bool $is_active Whether the viewer has this environment selected (ADR 037 §1). Not a
 *                           column: EnvironmentService loads it per viewer from `selections`.
 */
class Environment extends BaseULIDModel
{
    /** @use HasFactory<EnvironmentFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'owner_id',
        'last_pushed_at',
        'name',
    ];

    /** A local environment is deleted once this many hours pass after its last push (ADR 037 §4). */
    public const LOCAL_LIFETIME_HOURS = 24;

    protected function casts(): array
    {
        return [
            'last_pushed_at' => 'datetime',
        ];
    }

    /** When this local environment expires: 24 hours after its last push (its creation, if it has never
     *  recorded one). Null for a shared environment, which never expires (ADR 037 §4). */
    public function expiresAt(): ?CarbonInterface
    {
        if ($this->owner_id === null) {
            return null;
        }

        return ($this->last_pushed_at ?? $this->created_at)?->copy()->addHours(self::LOCAL_LIFETIME_HOURS);
    }

    /** Shared environments, plus `$user`'s own local one (ADR 037 §3): another member's local
     *  environment is hidden everywhere. Pass to `where()` on
     *  any query of this model.
     */
    public static function visibleTo(User $user): \Closure
    {
        return fn ($query) => $query->whereNull('owner_id')->orWhere('owner_id', $user->id);
    }

    /** The member whose private local environment this is; null for a shared one (ADR 037 §3).
     *  @return BelongsTo<User, $this> */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return HasMany<EnvironmentVariable, $this> */
    public function variables(): HasMany
    {
        return $this->hasMany(EnvironmentVariable::class);
    }

    /** @return HasMany<EnvironmentSelection, $this> */
    public function selections(): HasMany
    {
        return $this->hasMany(EnvironmentSelection::class);
    }

    /** @return HasOne<EnvironmentAuthConfig, $this> */
    public function authConfig(): HasOne
    {
        return $this->hasOne(EnvironmentAuthConfig::class);
    }
}
