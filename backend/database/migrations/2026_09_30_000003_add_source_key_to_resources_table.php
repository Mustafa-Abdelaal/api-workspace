<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** OpenAPI import identity for Resources (ADR 028 §4, §6): `schema:<Component>` or
 *  `response:<endpoint key>`, compared exactly (binary collation). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('resources', function (Blueprint $table) {
            $table->string('source_key', 700)->nullable()->collation('utf8mb4_bin')->after('description');
            $table->unique(['project_id', 'source_key']);
        });
    }

    public function down(): void
    {
        Schema::table('resources', function (Blueprint $table) {
            $table->index('project_id');
            $table->dropUnique(['project_id', 'source_key']);
            $table->dropColumn('source_key');
        });
    }
};
