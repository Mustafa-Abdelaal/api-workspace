<?php

namespace App\Models;

use Database\Factories\RequestDTOFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class RequestDTO extends BaseULIDModel
{
    /** @use HasFactory<RequestDTOFactory> */
    use HasFactory;

    protected $table = 'request_dtos';

    protected $fillable = [
        'endpoint_id',
        'description',
    ];

    protected static function booted(): void
    {
        static::deleting(function (RequestDTO $dto) {
            $dto->fields()->delete();
        });
    }

    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }

    /** Endpoints that reuse this DTO as their request schema via request_schema_id, distinct from the owning endpoint above. */
    public function referencingEndpoints(): HasMany
    {
        return $this->hasMany(Endpoint::class, 'request_schema_id');
    }

    public function fields(): MorphMany
    {
        return $this->morphMany(Field::class, 'fieldable');
    }
}
