<?php

namespace App\Enums;

enum HistoryEntryKind: string
{
    case Request = 'request';
    case OAuth2Token = 'oauth2_token';
}
