<?php

namespace App\Models;

use Database\Factories\EnvironmentVariableFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EnvironmentVariable extends BaseULIDModel
{
    /** @use HasFactory<EnvironmentVariableFactory> */
    use HasFactory;

    protected $fillable = [
        'environment_id',
        'key',
        'value',
        'is_secret',
    ];

    /** Null = not set; the client then guesses from the name (VAR-SECRET-FLAG). */
    protected $attributes = ['is_secret' => null];

    protected function casts(): array
    {
        return ['is_secret' => 'boolean'];
    }

    /** @return BelongsTo<Environment, $this> */
    public function environment(): BelongsTo
    {
        return $this->belongsTo(Environment::class);
    }
}
