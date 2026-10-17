<?php

namespace App\Models;

use Database\Factories\EnvironmentFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * @property bool $is_active Whether the viewer has this environment selected (ADR 037 §1). Not a
 *                           column: EnvironmentService loads it per viewer from `selections`.
 */
class Environment extends BaseULIDModel
{
    /** @use HasFactory<EnvironmentFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'name',
    ];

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
