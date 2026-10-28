<?php

namespace App\Models;

use App\Enums\HistoryEntryKind;
use Database\Factories\RequestHistoryEntryFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Larastan types these from the migration's column types, not the casts below.
 *
 * @property HistoryEntryKind $kind
 */
class RequestHistoryEntry extends BaseULIDModel
{
    /** @use HasFactory<RequestHistoryEntryFactory> */
    use HasFactory;

    /** Mirrors the column default so a freshly created entry serializes its kind. */
    protected $attributes = [
        'kind' => 'request',
    ];

    protected $fillable = [
        'endpoint_id',
        'kind',
        'method',
        'url',
        'request_headers',
        'request_body',
        'response_status_code',
        'response_headers',
        'response_body',
        'duration_ms',
        'auth_login_name',
    ];

    protected function casts(): array
    {
        return [
            'kind' => HistoryEntryKind::class,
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
