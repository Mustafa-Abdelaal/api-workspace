<?php

namespace App\Models;

use Database\Factories\GlobalVariableFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GlobalVariable extends BaseULIDModel
{
    /** @use HasFactory<GlobalVariableFactory> */
    use HasFactory;

    protected $fillable = [
        'user_id',
        'key',
        'value',
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
