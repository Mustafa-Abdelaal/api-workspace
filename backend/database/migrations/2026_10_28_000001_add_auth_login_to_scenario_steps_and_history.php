<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * AUTH-AREAS-5 (ADR 039 §7, §8). A Workflow step's explicit "Run as" login (empty: the runner's active
 * login in the step's area, as before) and the login name a History row's request was sent with (a
 * snapshot, so it survives a renamed or deleted login; old rows stay empty). Both additive and nullable.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->foreignUlid('auth_login_id')->nullable()->after('enabled')->constrained('auth_logins')->nullOnDelete();
        });

        Schema::table('request_history_entries', function (Blueprint $table) {
            $table->string('auth_login_name')->nullable()->after('duration_ms');
        });
    }

    public function down(): void
    {
        Schema::table('request_history_entries', function (Blueprint $table) {
            $table->dropColumn('auth_login_name');
        });

        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropConstrainedForeignId('auth_login_id');
        });
    }
};
