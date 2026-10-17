<?php

namespace App\Models;

use Database\Factories\IntegrationUserTokenFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A member's personal sync code for a project's integration (ADR 037 §2). A push with it acts as
 *  `user` and lands only in that user's local environment. */
class IntegrationUserToken extends BaseULIDModel
{
    /** @use HasFactory<IntegrationUserTokenFactory> */
    use HasFactory;

    /** The plain code, set only on the instance that just issued it (generate or rotate) so its
     *  Resource can show it once; never persisted — only `token_hash` is stored. */
    public ?string $plainToken = null;

    protected $fillable = [
        'project_integration_id',
        'user_id',
        'token_hash',
        'token_last_four',
        'last_used_at',
    ];

    protected $hidden = [
        'token_hash',
    ];

    protected function casts(): array
    {
        return [
            'last_used_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<ProjectIntegration, $this> */
    public function integration(): BelongsTo
    {
        return $this->belongsTo(ProjectIntegration::class, 'project_integration_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
