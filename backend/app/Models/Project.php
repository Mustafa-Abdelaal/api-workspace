<?php

namespace App\Models;

use App\Enums\AuthType;
use Database\Factories\ProjectFactory;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\HasOneThrough;

class Project extends BaseULIDModel
{
    /** @use HasFactory<ProjectFactory> */
    use HasFactory;

    protected $fillable = [
        'created_by',
        'name',
        'description',
        'base_url',
    ];

    protected function casts(): array
    {
        return [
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

    /** The *Default* login's auth type: the project's Default Auth since ADR 039 §10 moved it there.
     *  Null while the project has no Default login. @return Attribute<AuthType|null, never> */
    protected function defaultAuthType(): Attribute
    {
        return Attribute::get(fn (): ?AuthType => $this->defaultAuthLogin?->auth_type);
    }

    /** The *Default* login's auth config (ADR 039 §10). @return Attribute<array<string, mixed>|null, never> */
    protected function defaultAuthConfig(): Attribute
    {
        return Attribute::get(fn (): ?array => $this->defaultAuthLogin?->auth_config);
    }

    /** @return HasMany<AuthArea, $this> */
    public function authAreas(): HasMany
    {
        return $this->hasMany(AuthArea::class);
    }

    /** The project's source-sync integration (at most one per project, ADR 027).
     *  @return HasOne<ProjectIntegration, $this> */
    public function integration(): HasOne
    {
        return $this->hasOne(ProjectIntegration::class);
    }

    /** *Everything else*, the area of every endpoint no other area targets (ADR 039 §1).
     *  @return HasOne<AuthArea, $this> */
    public function defaultAuthArea(): HasOne
    {
        return $this->hasOne(AuthArea::class)->where('is_default', true);
    }

    /** The *Default* login: the default area's first login by position. `ProjectResource`'s
     *  `default_auth_type` / `default_auth_config` are read from it (ADR 039 §10).
     *
     *  @return HasOneThrough<AuthLogin, AuthArea, $this> */
    public function defaultAuthLogin(): HasOneThrough
    {
        return $this->hasOneThrough(AuthLogin::class, AuthArea::class, 'project_id', 'auth_area_id')
            ->where('auth_areas.is_default', true)
            ->orderBy('auth_logins.position')
            ->orderBy('auth_logins.id');
    }
}
