<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** "No Environment" is a selection too (ADR 037 §1): a row for (project, user) whose
 *  `environment_id` is null records that the account chose none, so it survives logout and
 *  follows the account to other browsers. A project with no row at all is "never chose" and
 *  still falls back to the default. The foreign key (cascade on delete) is kept. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('environment_selections', function (Blueprint $table) {
            $table->char('environment_id', 26)->nullable()->change();
        });
    }

    public function down(): void
    {
        // A "none" row has no environment to go back to: it is dropped, which returns the account
        // to the never-chose default.
        DB::table('environment_selections')->whereNull('environment_id')->delete();

        Schema::table('environment_selections', function (Blueprint $table) {
            $table->char('environment_id', 26)->nullable(false)->change();
        });
    }
};
