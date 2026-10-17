<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The environment one account has selected in one project (ADR 037 §1). Unique per
 * (project, user); switching rewrites the row and never touches another member's.
 */
class EnvironmentSelection extends BaseULIDModel
{
    protected $fillable = [
        'project_id',
        'user_id',
        'environment_id',
    ];

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Environment, $this> */
    public function environment(): BelongsTo
    {
        return $this->belongsTo(Environment::class);
    }
}
