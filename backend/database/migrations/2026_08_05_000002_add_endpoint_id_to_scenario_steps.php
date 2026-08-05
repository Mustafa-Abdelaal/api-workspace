<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->foreignUlid('endpoint_id')->nullable()->after('delay_ms')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropForeign(['endpoint_id']);
            $table->dropColumn('endpoint_id');
        });
    }
};
