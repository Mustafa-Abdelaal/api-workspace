<?php

namespace App\Enums;

enum AuthType: string
{
    case Inherit = 'inherit';
    case None = 'none';
    case Bearer = 'bearer';
    case Basic = 'basic';
    case ApiKey = 'api_key';
    case OAuth2 = 'oauth2';
}
