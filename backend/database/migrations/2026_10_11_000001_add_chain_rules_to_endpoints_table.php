<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** ADR 034: an endpoint's post-request extraction rules ("chain rules") are saved with it, like
 *  Postman's post-response scripts, instead of living only in the open tab. Additive and nullable:
 *  every existing endpoint starts with no saved rules. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->json('chain_rules')->nullable()->after('body_mode');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn('chain_rules');
        });
    }
};
