<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasUlids;

    protected $fillable = [
        'name',
        'email',
        'iam_subject_id',
        'password',
        'is_admin',
        'must_change_password',
        'temp_password_encrypted',
    ];

    protected $hidden = [
        'password',
        'temp_password_encrypted',
        'iam_subject_id',
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'is_admin' => 'boolean',
            'must_change_password' => 'boolean',
        ];
    }

    /** @return HasMany<Project, $this> */
    public function projects(): HasMany
    {
        return $this->hasMany(Project::class, 'created_by');
    }

    /** @return HasMany<ConcurrencyFixture, $this> */
    public function concurrencyFixtures(): HasMany
    {
        return $this->hasMany(ConcurrencyFixture::class, 'created_by');
    }

    /** @return HasMany<GlobalVariable, $this> */
    public function globalVariables(): HasMany
    {
        return $this->hasMany(GlobalVariable::class);
    }

    /** @return HasMany<ProjectMember, $this> */
    public function projectMemberships(): HasMany
    {
        return $this->hasMany(ProjectMember::class);
    }

    /** Personal sync codes (ADR 037 §2), one per integration at most. @return HasMany<IntegrationUserToken, $this> */
    public function integrationUserTokens(): HasMany
    {
        return $this->hasMany(IntegrationUserToken::class);
    }

    /** The member's private local environments, one per project (ADR 037 §3). @return HasMany<Environment, $this> */
    public function localEnvironments(): HasMany
    {
        return $this->hasMany(Environment::class, 'owner_id');
    }

    /** Endpoints only this member's local contract has (ADR 037 §3). @return HasMany<Endpoint, $this> */
    public function localEndpoints(): HasMany
    {
        return $this->hasMany(Endpoint::class, 'local_owner_id');
    }

    /** Resources only this member's local contract has (ADR 037 §3). @return HasMany<\App\Models\Resource, $this> */
    public function localResources(): HasMany
    {
        return $this->hasMany(Resource::class, 'local_owner_id');
    }

    /** The member's selected environment in each project (ADR 037 §1). @return HasMany<EnvironmentSelection, $this> */
    public function environmentSelections(): HasMany
    {
        return $this->hasMany(EnvironmentSelection::class);
    }

    /** The member's active login in each auth area (ADR 039 §3). @return HasMany<AuthLoginSelection, $this> */
    public function authLoginSelections(): HasMany
    {
        return $this->hasMany(AuthLoginSelection::class);
    }

    /** @return BelongsToMany<Team, $this> */
    public function teams(): BelongsToMany
    {
        return $this->belongsToMany(Team::class, 'team_members');
    }
}
