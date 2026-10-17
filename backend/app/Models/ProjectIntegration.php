<?php

namespace App\Models;

use Database\Factories\ProjectIntegrationFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProjectIntegration extends BaseULIDModel
{
    /** @use HasFactory<ProjectIntegrationFactory> */
    use HasFactory;

    /** The plain token, set only on the instance that just issued it (create or rotate) so its
     *  Resource can show it once; never persisted — only `token_hash` is stored (ADR 027 §4). */
    public ?string $plainToken = null;

    protected $fillable = [
        'project_id',
        'key',
        'token_hash',
        'token_last_four',
        'created_by',
        'last_synced_at',
        'last_status',
        'last_summary',
        'last_source',
        'last_error',
    ];

    protected $hidden = [
        'token_hash',
    ];

    protected function casts(): array
    {
        return [
            'last_synced_at' => 'datetime',
            'last_summary' => 'array',
            'last_source' => 'array',
        ];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<User, $this> */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** Each push source's current contract (ADR 031 §2). @return HasMany<IntegrationContract, $this> */
    public function contracts(): HasMany
    {
        return $this->hasMany(IntegrationContract::class);
    }

    /** Members' personal sync codes (ADR 037 §2). @return HasMany<IntegrationUserToken, $this> */
    public function userTokens(): HasMany
    {
        return $this->hasMany(IntegrationUserToken::class);
    }
}
