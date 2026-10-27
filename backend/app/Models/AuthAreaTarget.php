<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One folder or one endpoint an area covers (ADR 039 §1): exactly one of `folder_id` and
 * `endpoint_id` is set, and each folder or endpoint is a target of at most one area per project.
 */
class AuthAreaTarget extends BaseULIDModel
{
    protected $fillable = [
        'auth_area_id',
        'project_id',
        'folder_id',
        'endpoint_id',
    ];

    /** @return BelongsTo<AuthArea, $this> */
    public function authArea(): BelongsTo
    {
        return $this->belongsTo(AuthArea::class);
    }

    /** @return BelongsTo<Folder, $this> */
    public function folder(): BelongsTo
    {
        return $this->belongsTo(Folder::class);
    }

    /** @return BelongsTo<Endpoint, $this> */
    public function endpoint(): BelongsTo
    {
        return $this->belongsTo(Endpoint::class);
    }
}
