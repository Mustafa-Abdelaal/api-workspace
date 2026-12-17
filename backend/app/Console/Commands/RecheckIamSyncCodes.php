<?php

namespace App\Console\Commands;

use App\Services\IamSessionService;
use Illuminate\Console\Command;

/** Asks IAM once about each person who holds personal sync codes and has no live iSupply session
 *  (ADR 040 §7). Scheduled daily in `routes/console.php`. */
class RecheckIamSyncCodes extends Command
{
    protected $signature = 'iam:recheck-sync-codes';

    protected $description = 'Recheck iSupply access for idle holders of personal sync codes';

    public function handle(IamSessionService $iamSessionService): int
    {
        $ended = $iamSessionService->recheckIdleSyncCodeHolders();
        $this->info("Ended {$ended} iSupply ".($ended === 1 ? 'session' : 'sessions').'.');

        return self::SUCCESS;
    }
}
