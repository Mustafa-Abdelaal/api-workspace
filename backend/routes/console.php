<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('sanctum:prune-expired --hours=24')->daily();

// Local environments expire 24 hours after their last push (ADR 037 §4).
Schedule::command('environments:prune-local')->hourly();

// Personal sync codes of someone who lost iSupply access and never comes back (ADR 040 §7).
Schedule::command('iam:recheck-sync-codes')->daily()->withoutOverlapping();

// A deleted Workflow is kept a day so Undo can restore it with its run history.
Schedule::command('scenario-suites:prune-deleted')->hourly();
