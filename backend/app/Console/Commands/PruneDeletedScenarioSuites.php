<?php

namespace App\Console\Commands;

use App\Services\ScenarioSuiteService;
use Illuminate\Console\Command;

/** Permanently deletes Workflows deleted more than a day ago, with their steps and run history. Until
 *  then Undo can restore them. Scheduled hourly in `routes/console.php`; it sends no request. */
class PruneDeletedScenarioSuites extends Command
{
    protected $signature = 'scenario-suites:prune-deleted';

    protected $description = 'Permanently delete Workflows deleted more than a day ago';

    public function handle(ScenarioSuiteService $scenarioSuiteService): int
    {
        $pruned = $scenarioSuiteService->pruneDeleted();
        $this->info("Deleted {$pruned} ".($pruned === 1 ? 'Workflow' : 'Workflows').' for good.');

        return self::SUCCESS;
    }
}
