<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Local environments expire 24 hours after their last push (ADR 037 §4, F23): when a personal push
 *  last landed in a member's local environment. Null on shared environments. Local environments that
 *  exist today start their 24 hours now, so the first hourly purge after deploy deletes none of them. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('environments', function (Blueprint $table) {
            $table->timestamp('last_pushed_at')->nullable()->after('owner_id');
        });

        DB::table('environments')->whereNotNull('owner_id')->update(['last_pushed_at' => now()]);
    }

    public function down(): void
    {
        Schema::table('environments', function (Blueprint $table) {
            $table->dropColumn('last_pushed_at');
        });
    }
};
