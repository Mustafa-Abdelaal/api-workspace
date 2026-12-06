<?php

namespace App\Models;

use App\Enums\AuthType;
use Database\Factories\AuthLoginFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One login of an area (ADR 039 §1): a name, an auth type and its config, and an optional login
 * automation (ADR 016's fields). Defined once per project; what differs per environment comes from
 * `{{variables}}` (ADR 039 §2). Its token goes to `token_variable_key` (ADR 039 §4).
 *
 * @property AuthType $auth_type
 * @property array<string, mixed>|null $auth_config
 * @property list<array{key: string, value: string}>|null $extra_fields Fixed body fields the login request sends besides the username and password.
 * @property int|null $steps_using_count Workflow steps set to **Run as** this login in Workflows that are not deleted; set by `loadCount('visibleSteps as steps_using_count')`.
 */
class AuthLogin extends BaseULIDModel
{
    /** @use HasFactory<AuthLoginFactory> */
    use HasFactory;

    public const DEFAULT_NAME = 'Default';

    /** The migrated Default login keeps `token`, so every existing `{{token}}` keeps working (ADR 039 §4). */
    public const DEFAULT_TOKEN_VARIABLE_KEY = 'token';

    protected $attributes = [
        'auth_type' => 'none',
        'username_field' => 'username',
        'password_field' => 'password',
        'token_variable_key' => self::DEFAULT_TOKEN_VARIABLE_KEY,
    ];

    protected $fillable = [
        'auth_area_id',
        'name',
        'position',
        'auth_type',
        'auth_config',
        'login_endpoint_id',
        'login_endpoint_detached_from',
        'token_path',
        'username',
        'password',
        'username_field',
        'password_field',
        'extra_fields',
        'token_variable_key',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'auth_type' => AuthType::class,
            'auth_config' => 'array',
            'extra_fields' => 'array',
        ];
    }

    /** @return BelongsTo<AuthArea, $this> */
    public function authArea(): BelongsTo
    {
        return $this->belongsTo(AuthArea::class);
    }

    /** The Workflow steps set to **Run as** this login (ADR 039 §7). @return HasMany<ScenarioStep, $this> */
    public function steps(): HasMany
    {
        return $this->hasMany(ScenarioStep::class, 'auth_login_id');
    }

    /** Counted steps: the steps of Workflows that are not deleted, since a Workflow deleted in the
     *  last day is kept for Undo and is gone from the Workflows list. @return HasMany<ScenarioStep, $this> */
    public function visibleSteps(): HasMany
    {
        return $this->steps()->whereHas('suite');
    }

    /** @return BelongsTo<Endpoint, $this> */
    public function loginEndpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class, 'login_endpoint_id');
    }
}
