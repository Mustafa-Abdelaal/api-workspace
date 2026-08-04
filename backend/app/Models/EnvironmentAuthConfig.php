<?php

namespace App\Models;

use Database\Factories\EnvironmentAuthConfigFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EnvironmentAuthConfig extends BaseULIDModel
{
    /** @use HasFactory<EnvironmentAuthConfigFactory> */
    use HasFactory;

    protected $attributes = [
        'token_variable_key' => 'access_token',
    ];

    protected $fillable = [
        'environment_id',
        'login_endpoint_id',
        'token_path',
        'username',
        'password',
        'token_variable_key',
    ];

    public function environment(): BelongsTo
    {
        return $this->belongsTo(Environment::class);
    }

    public function loginEndpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class, 'login_endpoint_id');
    }
}
