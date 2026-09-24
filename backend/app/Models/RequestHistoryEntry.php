<?php

namespace App\Models;

use Database\Factories\RequestHistoryEntryFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RequestHistoryEntry extends BaseULIDModel
{
    /** @use HasFactory<RequestHistoryEntryFactory> */
    use HasFactory;

    protected $fillable = [
        'endpoint_id',
        'method',
        'url',
        'request_headers',
        'request_body',
        'response_status_code',
        'response_headers',
        'response_body',
        'duration_ms',
    ];

    protected function casts(): array
    {
        return [
            'request_headers' => 'array',
            'response_headers' => 'array',
            'response_status_code' => 'integer',
            'duration_ms' => 'integer',
        ];
    }

    /** @return BelongsTo<Endpoint, $this> */
    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }
}
