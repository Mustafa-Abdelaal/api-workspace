<?php

namespace App\Models;

use Database\Factories\ScenarioSuiteFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/** A deleted Workflow is soft-deleted, so Undo brings it back with its steps and run history; it is
 *  removed for good a day later (`scenario-suites:prune-deleted`). */
class ScenarioSuite extends BaseULIDModel
{
    /** @use HasFactory<ScenarioSuiteFactory> */
    use HasFactory;

    use SoftDeletes;

    protected $fillable = [
        'project_id',
        'created_by',
        'name',
        'description',
        'thread_count',
        'delay_ms',
    ];

    protected $casts = [
        'thread_count' => 'integer',
        'delay_ms' => 'integer',
    ];

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return HasMany<ScenarioStep, $this> */
    public function steps(): HasMany
    {
        return $this->hasMany(ScenarioStep::class)->orderBy('sort_order');
    }

    /** @return HasMany<ScenarioRun, $this> */
    public function runs(): HasMany
    {
        return $this->hasMany(ScenarioRun::class)->latest()->limit(50);
    }
}
