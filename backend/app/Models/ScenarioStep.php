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
        'sort_order',
        'label',
        'method',
        'url',
        'headers',
        'body',
        'assertions',
    ];

    protected $casts = [
        'method' => HttpMethod::class,
        'headers' => 'array',
        'body' => 'array',
        'assertions' => 'array',
        'sort_order' => 'integer',
    ];

    public function suite(): BelongsTo
    {
        return $this->belongsTo(ScenarioSuite::class, 'scenario_suite_id');
    }
}
