<?php

namespace App\Models;

use Database\Factories\EnvironmentAuthConfigFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EnvironmentAuthConfig extends BaseULIDModel
{
    /** @use HasFactory<EnvironmentAuthConfigFactory> */
    use HasFactory;

    // 'token' matches the variable name every other consumer already reads: the bearer
    // auth fallback (frontend authInjector) and every Postman-imported endpoint, which
    // arrive with no auth_config at all. Defaulting to 'access_token' meant Login Token
    // Automation wrote a variable nothing was looking for (2026-08-17 audit F-A5).
    protected $attributes = [
        'token_variable_key' => 'token',
        'username_field' => 'username',
        'password_field' => 'password',
    ];

    protected $fillable = [
        'environment_id',
        'login_endpoint_id',
        'login_endpoint_detached_from',
        'token_path',
        'username',
        'password',
        'username_field',
        'password_field',
        'token_variable_key',
    ];

    /** @return BelongsTo<Environment, $this> */
    public function environment(): BelongsTo
    {
        return $this->belongsTo(Environment::class);
    }

    /** @return BelongsTo<Endpoint, $this> */
    public function loginEndpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class, 'login_endpoint_id');
    }
}
