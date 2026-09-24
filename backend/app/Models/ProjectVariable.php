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
    ];

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
