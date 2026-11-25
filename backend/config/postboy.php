<?php

return [
    /*
     * The official "Postboy API" project: Postboy's own endpoints, pushed in by every deploy through
     * the normal sync route. The project is the one whose source-sync integration has this key; every
     * account is a member of it (view-only; admins edit). Create it once per instance with
     * `php artisan postboy:official-project`.
     */
    'official_integration_key' => env('POSTBOY_OFFICIAL_KEY', 'postboy'),

    'official_project_name' => 'Postboy API',

    'official_project_description' => 'Every Postboy endpoint with notes and examples, kept current by Postboy syncing itself on each deploy. Read it, try it with your own account, or copy the sync request into your own pipeline.',
];
