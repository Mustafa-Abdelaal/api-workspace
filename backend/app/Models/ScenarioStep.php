<?php

namespace App\Models;

use App\Enums\HttpMethod;
use Database\Factories\ScenarioStepFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ScenarioStep extends BaseULIDModel
{
    /** @use HasFactory<ScenarioStepFactory> */
    use HasFactory;

    protected $fillable = [
        'scenario_suite_id',
        'endpoint_id',
        'sort_order',
        'label',
        'method',
        'url',
        'headers',
        'body',
        'assertions',
        'extract',
        'thread_count',
        'delay_ms',
    ];

    protected $casts = [
        'method' => HttpMethod::class,
        'headers' => 'array',
        'body' => 'array',
        'assertions' => 'array',
        'extract' => 'array',
        'sort_order' => 'integer',
        'thread_count' => 'integer',
        'delay_ms' => 'integer',
    ];

    public function suite(): BelongsTo
    {
        return $this->belongsTo(ScenarioSuite::class, 'scenario_suite_id');
    }

    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }
}
