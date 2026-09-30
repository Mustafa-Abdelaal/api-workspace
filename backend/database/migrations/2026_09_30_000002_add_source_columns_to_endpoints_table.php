<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** OpenAPI import identity (ADR 028 §2, §6): the endpoint's key in the source document, the hash of
 *  its contract parts, and when the push last found the key gone. The key is compared exactly
 *  (binary collation), since `GET /Users` and `GET /users` are different operations. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->string('source_key', 700)->nullable()->collation('utf8mb4_bin')->after('order');
            $table->char('source_hash', 64)->nullable()->after('source_key');
            $table->timestamp('source_removed_at')->nullable()->after('source_hash');
            $table->unique(['project_id', 'source_key']);
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->index('project_id');
            $table->dropUnique(['project_id', 'source_key']);
            $table->dropColumn(['source_key', 'source_hash', 'source_removed_at']);
        });
    }
};
