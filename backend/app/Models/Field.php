<?php

namespace App\Models;

use App\Enums\FieldType;
use Database\Factories\FieldFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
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
        'description',
        'enum_values',
        'enum_labels',
        'sample_value',
        'alternatives',
        'resource_id',
    ];

    protected function casts(): array
    {
        return [
            'type' => FieldType::class,
            'required' => 'boolean',
            'nullable' => 'boolean',
            'enum_values' => 'array',
            'enum_labels' => 'array',
            'alternatives' => 'array',
        ];
    }

    /** @return MorphTo<Model, $this> */
    public function fieldable(): MorphTo
    {
        return $this->morphTo();
    }

    /** @return BelongsTo<\App\Models\Resource, $this> */
    public function resource(): BelongsTo
    {
        return $this->belongsTo(Resource::class);
    }
}
