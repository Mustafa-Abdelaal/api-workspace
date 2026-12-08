<?php

namespace App\Models;

use Illuminate\Support\Carbon;

/**
 * @property string $personal_access_token_id
 * @property string $refresh_token
 * @property Carbon $refresh_due_at
 * @property Carbon $updated_at When the refresh token was last stored.
 */
class IamSession extends BaseULIDModel
{
    protected $fillable = [
        'personal_access_token_id',
        'refresh_token',
        'refresh_due_at',
    ];

    protected $hidden = ['refresh_token'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'refresh_token' => 'encrypted',
            'refresh_due_at' => 'datetime',
        ];
    }
}
