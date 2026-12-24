<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** REQUEST-WAIT-TIME: how many seconds Send waits for this endpoint's reply. Additive and nullable:
 *  null keeps the default of whichever path sends the request. No import ever writes it. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->unsignedSmallInteger('wait_seconds')->nullable()->after('chain_rules');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn('wait_seconds');
        });
    }
};
