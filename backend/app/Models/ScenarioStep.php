<?php

namespace App\Models;

use App\Casts\JsonPreservingObjects;
use App\Enums\AuthType;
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
        'detached_from',
        'detached_dismissed_by',
        'detached_dismissed_at',
        'sort_order',
        'label',
        'method',
        'url',
        'headers',
        'path_params',
        'body',
        'body_mode',
        'assertions',
        'extract',
        'thread_count',
        'delay_ms',
        'auth_type',
        'auth_config',
        'blocking',
        'enabled',
        'auth_login_id',
    ];

    protected $casts = [
        'method' => HttpMethod::class,
        'headers' => 'array',
        'path_params' => 'array',
        // Not `array`: that cast turns a saved `{}` (or `{"a":{}}`) into `[]`.
        'body' => JsonPreservingObjects::class,
        'assertions' => 'array',
        'extract' => 'array',
        'sort_order' => 'integer',
        'thread_count' => 'integer',
        'delay_ms' => 'integer',
        'auth_type' => AuthType::class,
        'auth_config' => 'array',
        'blocking' => 'boolean',
        'enabled' => 'boolean',
        'detached_dismissed_at' => 'datetime',
    ];

    /** @return BelongsTo<ScenarioSuite, $this> */
    public function suite(): BelongsTo
    {
        return $this->belongsTo(ScenarioSuite::class, 'scenario_suite_id');
    }

    /** @return BelongsTo<Endpoint, $this> */
    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }

    /** The login this step runs as, when the author picked one (ADR 039 §7); null follows the runner's active login.
     *  @return BelongsTo<AuthLogin, $this> */
    public function authLogin(): BelongsTo
    {
        return $this->belongsTo(AuthLogin::class);
    }

    /** Who dismissed the note that sync deleted this step's endpoint (ADR 037 §6.4).
     *  @return BelongsTo<User, $this> */
    public function detachedDismissedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'detached_dismissed_by');
    }
}
