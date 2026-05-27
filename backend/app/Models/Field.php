<?php

namespace App\Models;

use App\Enums\FieldType;
use Database\Factories\FieldFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class Field extends BaseULIDModel
{
    /** @use HasFactory<FieldFactory> */
    use HasFactory;

    protected $fillable = [
        'name',
        'type',
        'required',
        'nullable',
        'default_value',
        'example',
        'enum_values',
    ];

    protected function casts(): array
    {
        return [
            'type' => FieldType::class,
            'required' => 'boolean',
            'nullable' => 'boolean',
            'enum_values' => 'array',
        ];
    }

    public function fieldable(): MorphTo
    {
        return $this->morphTo();
    }
}
