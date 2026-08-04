<?php

namespace App\Models;

use Database\Factories\EnvironmentFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Environment extends BaseULIDModel
{
    /** @use HasFactory<EnvironmentFactory> */
    use HasFactory;

    protected $attributes = [
        'is_active' => false,
    ];

    protected $fillable = [
        'project_id',
        'name',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
        ];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function variables(): HasMany
    {
        return $this->hasMany(EnvironmentVariable::class);
    }

    public function authConfig(): HasOne
    {
        return $this->hasOne(EnvironmentAuthConfig::class);
    }
}
