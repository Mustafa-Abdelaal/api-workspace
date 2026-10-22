<?php

namespace App\Models;

use App\Casts\JsonPreservingObjects;
use Database\Factories\EndpointExampleFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EndpointExample extends BaseULIDModel
{
    /** @use HasFactory<EndpointExampleFactory> */
    use HasFactory;

    protected $attributes = [
        'order' => 0,
        'generated' => false,
    ];

    protected $fillable = [
        'endpoint_id',
        'name',
        'request_method',
        'request_url',
        'request_headers',
        'request_query_params',
        'request_body',
        'response_status_code',
        'response_body',
        'response_headers',
        'response_body_text',
        'contract_snapshot',
        'generated',
        'order',
    ];

    protected function casts(): array
    {
        return [
            'request_headers' => 'array',
            'request_query_params' => 'array',
            // Not `array`: that cast turns a saved `{}` (or `{"a":{}}`) into `[]`.
            'request_body' => JsonPreservingObjects::class,
            'response_body' => JsonPreservingObjects::class,
            'response_headers' => 'array',
            'contract_snapshot' => 'array',
            'generated' => 'boolean',
        ];
    }

    /** @return BelongsTo<Endpoint, $this> */
    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }
}
