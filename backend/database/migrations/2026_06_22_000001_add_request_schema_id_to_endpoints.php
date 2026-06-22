<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->foreignUlid('request_schema_id')
                ->after('resource_id')
                ->nullable()
                ->constrained('request_dtos')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropForeign(['request_schema_id']);
            $table->dropColumn('request_schema_id');
        });
    }
};
