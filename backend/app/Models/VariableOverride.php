<?php

namespace App\Models;

use Database\Factories\VariableOverrideFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VariableOverride extends BaseULIDModel
{
    /** @use HasFactory<VariableOverrideFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'user_id',
        'key',
        'value',
    ];

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
