<?php

namespace App\Models;

use Database\Factories\ScenarioSuiteFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ScenarioSuite extends BaseULIDModel
{
    /** @use HasFactory<ScenarioSuiteFactory> */
    use HasFactory;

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

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function steps(): HasMany
    {
        return $this->hasMany(ScenarioStep::class)->orderBy('sort_order');
    }

    public function runs(): HasMany
    {
        return $this->hasMany(ScenarioRun::class)->latest()->limit(50);
    }
}
