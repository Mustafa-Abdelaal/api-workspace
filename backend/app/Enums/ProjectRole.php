<?php

namespace App\Enums;

enum ProjectRole: string
{
    case Owner = 'owner';
    case Backend = 'backend';
    case Frontend = 'frontend';
    case Qa = 'qa';

    /** Whether a member with this role may edit the project's content when the owner
     *  hasn't set a per-member override (ADR 025). The only place this pair is written. */
    public function editsByDefault(): bool
    {
        return $this === self::Owner || $this === self::Backend;
    }
}
