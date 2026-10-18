<?php

namespace App\Console\Commands;

use App\Services\EnvironmentService;
use Illuminate\Console\Command;

/** Deletes local environments idle 24 hours or more since their last push (ADR 037 §4). Scheduled
 *  hourly in `routes/console.php`; data housekeeping like `sanctum:prune-expired`, it sends no request. */
class PruneLocalEnvironments extends Command
{
    protected $signature = 'environments:prune-local';

    protected $description = 'Permanently delete local environments idle for 24 hours or more since their last push';

    public function handle(EnvironmentService $environmentService): int
    {
        $pruned = $environmentService->pruneExpiredLocal();
        $this->info("Deleted {$pruned} expired local ".($pruned === 1 ? 'environment' : 'environments').'.');

        return self::SUCCESS;
    }
}
