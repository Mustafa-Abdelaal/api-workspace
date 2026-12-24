<?php

namespace App\Models;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Enums\ResponseShape;
use Database\Factories\EndpointFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class Endpoint extends BaseULIDModel
{
    /** @use HasFactory<EndpointFactory> */
    use HasFactory;

    /** The column defaults, so an endpoint that was just created reads the same as one loaded back. */
    protected $attributes = [
        'response_shape' => 'single',
        'response_wrapped' => true,
    ];

    protected $fillable = [
        'project_id',
        'folder_id',
        'resource_id',
        'response_shape',
        'response_wrapped',
        'request_schema_id',
        'method',
        'path',
        'name',
        'description',
        'notes',
        'field_notes',
        'postman_item_id',
        'auth_type',
        'auth_config',
        'query_params',
        'query_param_docs',
        'headers',
        'path_params',
        'path_param_docs',
        'body',
        'body_mode',
        'chain_rules',
        'wait_seconds',
        'order',
        'source_key',
        'source_hash',
        'source_removed_at',
        'local_owner_id',
    ];

    /** Shared rows, plus `$user`'s own local-only ones (ADR 037 §3): an endpoint that exists only in
     *  another member's local contract is hidden everywhere. Pass to `where()` on
     *  any query of this model.
     */
    public static function visibleTo(User $user): \Closure
    {
        return fn ($query) => $query->whereNull('local_owner_id')->orWhere('local_owner_id', $user->id);
    }

    /** The member whose local contract alone has this endpoint; null once it is shared (ADR 037 §3).
     *  @return BelongsTo<User, $this> */
    public function localOwner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'local_owner_id');
    }

    protected function casts(): array
    {
        return [
            'method' => HttpMethod::class,
            'auth_type' => AuthType::class,
            'response_shape' => ResponseShape::class,
            'response_wrapped' => 'boolean',
            'auth_config' => 'array',
            'field_notes' => 'array',
            'query_params' => 'array',
            'query_param_docs' => 'array',
            'headers' => 'array',
            'path_params' => 'array',
            'path_param_docs' => 'array',
            'chain_rules' => 'array',
            'wait_seconds' => 'integer',
            'order' => 'integer',
            'source_removed_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    protected static function booted(): void
    {
        static::deleting(function (Endpoint $endpoint) {
            $endpoint->responseFields()->delete();
        });
    }

    /** The keys this endpoint adds to its Resource (ADR 030 §2).
     *  @return MorphMany<Field, $this> */
    public function responseFields(): MorphMany
    {
        return $this->morphMany(Field::class, 'fieldable');
    }

    /** @return HasOne<RequestDTO, $this> */
    public function requestDTO(): HasOne
    {
        return $this->hasOne(RequestDTO::class);
    }

    /** @return BelongsTo<RequestDTO, $this> */
    public function requestSchema(): BelongsTo
    {
        return $this->belongsTo(RequestDTO::class, 'request_schema_id');
    }

    /** @return BelongsTo<\App\Models\Resource, $this> */
    public function resource(): BelongsTo
    {
        return $this->belongsTo(Resource::class);
    }

    /** @return BelongsTo<Folder, $this> */
    public function folder(): BelongsTo
    {
        return $this->belongsTo(Folder::class);
    }

    /** @return HasMany<EndpointExample, $this> */
    public function examples(): HasMany
    {
        return $this->hasMany(EndpointExample::class);
    }

    /** @return HasMany<RequestHistoryEntry, $this> */
    public function historyEntries(): HasMany
    {
        return $this->hasMany(RequestHistoryEntry::class);
    }

    /** Workflow steps bound to this endpoint. @return HasMany<ScenarioStep, $this> */
    public function scenarioSteps(): HasMany
    {
        return $this->hasMany(ScenarioStep::class);
    }

    /** Logins whose automation logs in through this endpoint (ADR 039 §9). @return HasMany<AuthLogin, $this> */
    public function loginAuthLogins(): HasMany
    {
        return $this->hasMany(AuthLogin::class, 'login_endpoint_id');
    }
}
