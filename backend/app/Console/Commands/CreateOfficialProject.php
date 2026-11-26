<?php

namespace App\Console\Commands;

use App\Services\OfficialProjectService;
use App\Services\OfficialProjectSetupService;
use Illuminate\Console\Command;

/** Creates the official "Postboy API" project and its `postboy` integration once, and makes every
 *  account a member of it (view-only; admins edit). Safe to run again: it only adds what is missing.
 *  The deploy runs it with `--existing-only` after the self-push, so the login link and the sync
 *  endpoint's `Bearer {{syncCode}}` are set without an admin rerunning it by hand. */
class CreateOfficialProject extends Command
{
    protected $signature = 'postboy:official-project {--owner= : Email of the account that owns the project (default: the oldest admin)} {--existing-only : Only refresh a project that already exists; never create one, so no project code is printed (for the deploy step)}';

    protected $description = 'Create the official Postboy API project and its sync integration once, and add every account to it';

    public function handle(OfficialProjectSetupService $setup, OfficialProjectService $official): int
    {
        if ($this->option('existing-only') && $official->officialProject() === null) {
            $this->info('The official project does not exist yet: nothing to refresh. Create it once with php artisan postboy:official-project (DEPLOYMENT.md).');

            return self::SUCCESS;
        }

        $owner = $official->findOwnerCandidate($this->option('owner') ?: null);

        if ($owner === null) {
            $this->error('No owner found: pass --owner=<email of an existing account>, or create an admin first.');

            return self::FAILURE;
        }

        if (! $owner->is_admin) {
            $this->error("{$owner->email} is not an admin: the official project must be owned by an admin.");

            return self::FAILURE;
        }

        if ($official->officialKeyIsSquatted()) {
            $this->error('An integration with the key "'.OfficialProjectService::officialKey().'" exists but was not created by an admin. Delete that integration, then run this again.');

            return self::FAILURE;
        }

        $result = $setup->ensure($owner);
        $added = $official->addAllAccounts($result['project']);

        if ($result['code'] !== null) {
            $this->info("Created the \"{$result['project']->name}\" project, owned by {$owner->email}.");
            $this->warn('Project code (shown once; store it as the POSTBOY_SYNC_CODE pipeline secret):');
            $this->line($result['code']);
        } else {
            $this->info("The \"{$result['project']->name}\" project already exists.");
        }

        $this->info("Added {$added} ".($added === 1 ? 'account' : 'accounts').' to it.');

        return self::SUCCESS;
    }
}
