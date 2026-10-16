<?php

namespace App\Models;

use Database\Factories\VariableOverrideFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VariableOverride extends BaseULIDModel
{
    /** @use HasFactory<VariableOverrideFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'user_id',
        'environment_id',
        'key',
        'value',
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

    /**
     * The one environment this override applies to — null means every environment of the project.
     *
     * @return BelongsTo<Environment, $this>
     */
    public function environment(): BelongsTo
    {
        return $this->belongsTo(Environment::class);
    }
}
