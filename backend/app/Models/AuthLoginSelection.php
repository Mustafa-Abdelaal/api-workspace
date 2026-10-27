<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The login one account has active in one area (ADR 039 §3), like an environment selection (ADR 037
 * §1). Unique per (user, area); switching rewrites the row and never touches a teammate's. No row
 * means the area's first login by position.
 */
class AuthLoginSelection extends BaseULIDModel
{
    protected $fillable = [
        'user_id',
        'auth_area_id',
        'auth_login_id',
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<AuthArea, $this> */
    public function authArea(): BelongsTo
    {
        return $this->belongsTo(AuthArea::class);
    }

    /** @return BelongsTo<AuthLogin, $this> */
    public function authLogin(): BelongsTo
    {
        return $this->belongsTo(AuthLogin::class);
    }
}
