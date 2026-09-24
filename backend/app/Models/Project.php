<?php

namespace App\Models;

use App\Enums\AuthType;
use Database\Factories\ProjectFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;

class Project extends BaseULIDModel
{
    /** @use HasFactory<ProjectFactory> */
    use HasFactory;

    protected $fillable = [
        'created_by',
        'name',
        'description',
        'base_url',
        'default_auth_type',
        'default_auth_config',
    ];

    protected function casts(): array
    {
        return [
            'default_auth_type' => AuthType::class,
            'default_auth_config' => 'array',
            'is_verified' => 'boolean',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return HasMany<Endpoint, $this> */
    public function endpoints(): HasMany
    {
        return $this->hasMany(Endpoint::class);
    }

    /** @return HasMany<\App\Models\Resource, $this> */
    public function resources(): HasMany
    {
        return $this->hasMany(Resource::class);
    }

    /** @return HasMany<Folder, $this> */
    public function folders(): HasMany
    {
        return $this->hasMany(Folder::class);
    }

    /** @return HasMany<ProjectMember, $this> */
    public function members(): HasMany
    {
        return $this->hasMany(ProjectMember::class);
    }

    /** @return BelongsToMany<User, $this> */
    public function memberUsers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'project_members')->withPivot('role')->withTimestamps();
    }

    /** @return HasMany<Environment, $this> */
    public function environments(): HasMany
    {
        return $this->hasMany(Environment::class);
    }

    /** @return HasMany<ProjectVariable, $this> */
    public function variables(): HasMany
    {
        return $this->hasMany(ProjectVariable::class);
    }

    /** @return HasMany<ProjectDefaultHeader, $this> */
    public function defaultHeaders(): HasMany
    {
        return $this->hasMany(ProjectDefaultHeader::class);
    }

    /** @return HasMany<ScenarioSuite, $this> */
    public function scenarioSuites(): HasMany
    {
        return $this->hasMany(ScenarioSuite::class);
    }

    /** @return HasManyThrough<RequestDTO, Endpoint, $this> */
    public function dtos(): HasManyThrough
    {
        return $this->hasManyThrough(RequestDTO::class, Endpoint::class);
    }
}
