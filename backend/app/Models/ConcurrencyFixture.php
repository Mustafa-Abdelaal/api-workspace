<?php

namespace App\Models;

use Database\Factories\ConcurrencyFixtureFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ConcurrencyFixture extends BaseULIDModel
{
    /** @use HasFactory<ConcurrencyFixtureFactory> */
    use HasFactory;

    protected $fillable = [
        'created_by',
        'slots_remaining',
    ];

    protected function casts(): array
    {
        return [
            'slots_remaining' => 'integer',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
