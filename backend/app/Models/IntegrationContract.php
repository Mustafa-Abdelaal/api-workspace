<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One push source's current contract (ADR 031 §2): the mapped plan it last pushed. A null
 * `environment_id` is the Manual push, a push that named no environment.
 *
 * @property array{endpoints: array<string, array<string, mixed>>, resources: array<string, array{hash: string, fields: list<array<string, mixed>>}>} $contract
 * @property array<string, string|null>|null $source
 * @property array{added: int, changed: int, removed: int, unchanged: int}|null $summary
 */
class IntegrationContract extends BaseULIDModel
{
    protected $fillable = [
        'project_integration_id',
        'environment_id',
        'contract',
        'source',
        'summary',
        'synced_at',
    ];

    protected function casts(): array
    {
        return [
            'contract' => 'array',
            'source' => 'array',
            'summary' => 'array',
            'synced_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<ProjectIntegration, $this> */
    public function integration(): BelongsTo
    {
        return $this->belongsTo(ProjectIntegration::class, 'project_integration_id');
    }

    /** @return BelongsTo<Environment, $this> */
    public function environment(): BelongsTo
    {
        return $this->belongsTo(Environment::class);
    }
}
