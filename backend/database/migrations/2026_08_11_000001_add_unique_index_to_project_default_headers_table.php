<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Table collation is utf8mb4_unicode_ci (case-insensitive), so two rows
        // differing only by key case (e.g. `Content-Type` / `content-type`) are
        // already duplicates by the unique index added below — clean those up
        // first (keep the earliest-created row per project+key) so the index
        // can be added without failing on existing dev/seed data (Phase 6.2 P0-2).
        DB::statement(<<<'SQL'
            DELETE t1 FROM project_default_headers t1
            INNER JOIN project_default_headers t2
                ON t1.project_id = t2.project_id
                AND t1.`key` = t2.`key`
                AND t1.id > t2.id
        SQL);

        Schema::table('project_default_headers', function (Blueprint $table) {
            $table->unique(['project_id', 'key']);
        });
    }

    public function down(): void
    {
        Schema::table('project_default_headers', function (Blueprint $table) {
            $table->dropUnique(['project_id', 'key']);
        });
    }
};
