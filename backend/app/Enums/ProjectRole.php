<?php

namespace App\Enums;

enum ProjectRole: string
{
    case Owner = 'owner';
    case Backend = 'backend';
    case Frontend = 'frontend';
    case Qa = 'qa';
}
