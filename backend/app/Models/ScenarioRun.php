<?php

namespace App\Models;

use Database\Factories\ScenarioRunFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ScenarioRun extends BaseULIDModel
{
    /** @use HasFactory<ScenarioRunFactory> */
    use HasFactory;

    protected $fillable = [
        'scenario_suite_id',
        'created_by',
        'passed',
        'started_at',
        'finished_at',
        'steps',
        'thread_variables',
    ];

    protected $casts = [
        'passed' => 'boolean',
        'started_at' => 'datetime',
        'finished_at' => 'datetime',
        'steps' => 'array',
        'thread_variables' => 'array',
    ];

    public function suite(): BelongsTo
    {
        return $this->belongsTo(ScenarioSuite::class, 'scenario_suite_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
