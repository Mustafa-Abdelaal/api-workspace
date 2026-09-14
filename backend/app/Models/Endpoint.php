<?php

namespace App\Models;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use Database\Factories\EndpointFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Endpoint extends BaseULIDModel
{
    /** @use HasFactory<EndpointFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'folder_id',
        'resource_id',
        'request_schema_id',
        'method',
        'path',
        'name',
        'description',
        'auth_type',
        'auth_config',
        'query_params',
        'headers',
        'path_params',
        'body',
        'body_mode',
        'order',
    ];

    protected function casts(): array
    {
        return [
            'method' => HttpMethod::class,
            'auth_type' => AuthType::class,
            'auth_config' => 'array',
            'query_params' => 'array',
            'headers' => 'array',
            'path_params' => 'array',
            'order' => 'integer',
        ];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function requestDTO(): HasOne
    {
        return $this->hasOne(RequestDTO::class);
    }

    public function requestSchema(): BelongsTo
    {
        return $this->belongsTo(RequestDTO::class, 'request_schema_id');
    }

    public function resource(): BelongsTo
    {
        return $this->belongsTo(Resource::class);
    }

    public function folder(): BelongsTo
    {
        return $this->belongsTo(Folder::class);
    }

    public function examples(): HasMany
    {
        return $this->hasMany(EndpointExample::class);
    }

    public function historyEntries(): HasMany
    {
        return $this->hasMany(RequestHistoryEntry::class);
    }
}
