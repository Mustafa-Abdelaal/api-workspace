<?php

namespace App\Models;

use Database\Factories\ProjectDefaultHeaderFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProjectDefaultHeader extends BaseULIDModel
{
    /** @use HasFactory<ProjectDefaultHeaderFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'key',
        'value',
        'order',
    ];

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
