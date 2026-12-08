<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // Login with iSupply (ADR 040): a confidential IAM Client with PKCE.
    'iam' => [
        'sso_enabled' => (bool) env('IAM_SSO_ENABLED', false),
        // The address the person's browser opens.
        'base_url' => env('IAM_BASE_URL'),
        // The address this server calls, when it differs from the browser's.
        'internal_base_url' => env('IAM_INTERNAL_BASE_URL') ?: env('IAM_BASE_URL'),
        'client_id' => env('IAM_CLIENT_ID'),
        'client_secret' => env('IAM_CLIENT_SECRET'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
