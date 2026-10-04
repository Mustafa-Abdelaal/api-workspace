<?php

namespace App\Enums;

/** How an endpoint returns its Resource (ADR 030 §1). */
enum ResponseShape: string
{
    case Single = 'single';
    case List = 'list';
    case Paginated = 'paginated';
}
