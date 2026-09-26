<?php

namespace App\Models;

use App\Enums\ProjectRole;
use Database\Factories\ProjectMemberFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Larastan types these from the migration's column types, not the casts below.
 *
 * @property ProjectRole $role
 * @property bool|null $edit_override
 */
class ProjectMember extends BaseULIDModel
{
    /** @use HasFactory<ProjectMemberFactory> */
    use HasFactory;

    protected $fillable = [
        'project_id',
        'user_id',
        'role',
        'edit_override',
    ];

    protected function casts(): array
    {
        return [
            'role' => ProjectRole::class,
            'edit_override' => 'boolean',
        ];
    }

    /** The member's effective edit right: the owner always edits; anyone else follows
     *  the owner's per-member override, else their role's default (ADR 025). */
    public function canEdit(): bool
    {
        if ($this->role === ProjectRole::Owner) {
            return true;
        }

        return $this->edit_override ?? $this->role->editsByDefault();
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
