<?php

namespace App\Models;

use Database\Factories\ProjectVariableFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProjectVariable extends BaseULIDModel
{
    /** @use HasFactory<ProjectVariableFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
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

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
