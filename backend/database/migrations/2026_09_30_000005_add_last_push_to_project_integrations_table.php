<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The last push that wasn't a dry run (ADR 028 §5) — there is no run history table. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_integrations', function (Blueprint $table) {
            $table->string('last_status', 16)->nullable()->after('last_synced_at');
            $table->json('last_summary')->nullable()->after('last_status');
            $table->json('last_source')->nullable()->after('last_summary');
            $table->text('last_error')->nullable()->after('last_source');
        });
    }

    public function down(): void
    {
        Schema::table('project_integrations', function (Blueprint $table) {
            $table->dropColumn(['last_status', 'last_summary', 'last_source', 'last_error']);
        });
    }
};
