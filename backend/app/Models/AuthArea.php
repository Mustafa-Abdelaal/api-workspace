<?php

namespace App\Models;

use Database\Factories\AuthAreaFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A set of endpoints that share one kind of login, picked as folders plus single endpoints (ADR 039
 * §1). Every project has one default area, *Everything else*, that covers every endpoint no other
 * area targets; it can't be deleted and has no targets.
 */
class AuthArea extends BaseULIDModel
{
    /** @use HasFactory<AuthAreaFactory> */
    use HasFactory;

    public const DEFAULT_NAME = 'Everything else';

    protected $fillable = [
        'project_id',
        'name',
        'position',
        'is_default',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'is_default' => 'boolean',
        ];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return HasMany<AuthAreaTarget, $this> */
    public function targets(): HasMany
    {
        return $this->hasMany(AuthAreaTarget::class);
    }

    /** By position: with no selection, a person uses the first (ADR 039 §3). @return HasMany<AuthLogin, $this> */
    public function logins(): HasMany
    {
        return $this->hasMany(AuthLogin::class)->orderBy('position')->orderBy('id');
    }

    /** @return HasMany<AuthLoginSelection, $this> */
    public function selections(): HasMany
    {
        return $this->hasMany(AuthLoginSelection::class);
    }
}
