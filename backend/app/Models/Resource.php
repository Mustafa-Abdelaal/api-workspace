<?php

namespace App\Models;

use Database\Factories\ResourceFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class Resource extends BaseULIDModel
{
    /** @use HasFactory<ResourceFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'parent_id',
        'name',
        'description',
        'source_key',
    ];

    protected static function booted(): void
    {
        static::deleting(function (Resource $resource) {
            $resource->fields()->delete();
        });
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return MorphMany<Field, $this> */
    public function fields(): MorphMany
    {
        return $this->morphMany(Field::class, 'fieldable');
    }

    /** @return BelongsTo<\App\Models\Resource, $this> */
    public function parent(): BelongsTo
    {
        return $this->belongsTo(Resource::class, 'parent_id');
    }

    /** @return HasMany<\App\Models\Resource, $this> */
    public function children(): HasMany
    {
        return $this->hasMany(Resource::class, 'parent_id');
    }

    /** @return HasMany<Endpoint, $this> */
    public function endpoints(): HasMany
    {
        return $this->hasMany(Endpoint::class, 'resource_id');
    }
}
