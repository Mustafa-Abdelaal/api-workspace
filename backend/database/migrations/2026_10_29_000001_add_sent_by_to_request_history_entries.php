<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * UX-history-no-sender (A). Who sent a History row's request, so a shared endpoint's History can say
 * whose failure is whose and filter to Mine. Additive and nullable: rows saved before it stay empty, and
 * a removed member's rows keep their request but lose the name.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('request_history_entries', function (Blueprint $table) {
            $table->foreignUlid('sent_by')->nullable()->after('auth_login_name')->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('request_history_entries', function (Blueprint $table) {
            $table->dropConstrainedForeignId('sent_by');
        });
    }
};
