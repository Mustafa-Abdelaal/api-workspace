<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->unsignedInteger('thread_count')->nullable()->after('extract');
            $table->unsignedInteger('delay_ms')->nullable()->after('thread_count');
        });
    }

    public function down(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropColumn(['thread_count', 'delay_ms']);
        });
    }
};
