<?php

namespace App\Console\Commands;

use App\Services\AuthLoginMigrationService;
use Illuminate\Console\Command;

/** Prints what the auth-areas migration (ADR 039 §10) would copy into each project's *Default* login,
 *  which usernames and passwords become environment variables, and every project whose environments
 *  disagree on login endpoint or token path. Writes nothing: the migration itself does the copy. Run
 *  it against a database before `php artisan migrate` takes that database past the migration. */
class MigrateAuthLogins extends Command
{
    protected $signature = 'postboy:migrate-auth-logins {--dry-run : Print the copy without writing anything}';

    /** Auth types as Project Settings names them. */
    private const AUTH_TYPE_NAMES = [
        'none' => 'No Auth',
        'bearer' => 'Bearer Token',
        'basic' => 'Basic Auth',
        'api_key' => 'API Key',
        'oauth2' => 'OAuth 2.0',
    ];

    protected $description = 'Preview how Default Auth and Login Token Automation become each project\'s Default login';

    public function handle(AuthLoginMigrationService $authLoginMigrationService): int
    {
        if (! $authLoginMigrationService->hasOldStorage()) {
            $this->info('Nothing to migrate: this database already keeps auth in areas and logins.');

            return self::SUCCESS;
        }
        if (! $this->option('dry-run')) {
            $this->error('This command only previews the copy. Run it with --dry-run; `php artisan migrate` performs it.');

            return self::FAILURE;
        }

        $plans = $authLoginMigrationService->plan();
        $withAutomation = 0;
        $withVariables = 0;
        $withDisagreements = 0;
        $plain = 0;
        foreach ($plans as $plan) {
            $login = $plan['login'];
            if ($login['auth_type'] === 'none' && $login['auth_config'] === null && $plan['set_up_environments'] === [] && $plan['notes'] === []) {
                // Nothing to carry over: an empty Default login, counted in the summary.
                $plain++;

                continue;
            }
            $this->line('Project "'.$plan['project_name'].'" ('.$plan['project_id'].')');
            $this->line('  Default login: '.(self::AUTH_TYPE_NAMES[$login['auth_type']] ?? $login['auth_type']).($login['auth_config'] === null ? '' : ', with its saved settings'));
            if ($plan['set_up_environments'] !== []) {
                $withAutomation++;
                $this->line('  Login automation from '.implode(', ', $plan['set_up_environments']).': '
                    .($plan['login_endpoint_label'] ?? 'no login endpoint'.($login['login_endpoint_detached_from'] ? ' (sync deleted '.$login['login_endpoint_detached_from'].')' : ''))
                    .', token path '.($login['token_path'] ?? '(none)')
                    .', token variable '.$login['token_variable_key']);
            }
            if ($plan['newly_logging_in'] !== []) {
                $this->warn('  Now also logs in: '.implode(', ', $plan['newly_logging_in']).' (had no login automation, now share this one)');
            }
            foreach ($plan['variables'] as $variable) {
                $this->line('  '.ucfirst($variable['field']).' moves into {{'.$variable['key'].'}}, set in '
                    .implode(', ', array_column($variable['values'], 'environment_name')));
            }
            if ($plan['variables'] !== []) {
                $withVariables++;
            }
            foreach ($plan['disagreements'] as $disagreement) {
                $this->warn('  Environments disagree on '.$disagreement);
            }
            if ($plan['disagreements'] !== []) {
                $withDisagreements++;
            }
            foreach ($plan['notes'] as $note) {
                $this->warn('  Note: '.$note);
            }
        }

        $this->newLine();
        $this->info(count($plans).' '.(count($plans) === 1 ? 'project' : 'projects').': '
            .$withAutomation.' with login automation, '
            .$withVariables.' with usernames or passwords turned into variables, '
            .$withDisagreements.' whose environments disagree on a login setting, '
            .$plain.' with no Default Auth or login automation (they get an empty Default login). Nothing was written.');

        return self::SUCCESS;
    }
}
