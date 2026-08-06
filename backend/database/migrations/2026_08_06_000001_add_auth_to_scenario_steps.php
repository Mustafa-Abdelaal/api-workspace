<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->string('auth_type', 20)->nullable()->after('delay_ms');
            $table->json('auth_config')->nullable()->after('auth_type');
        });
    }

    public function down(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropColumn(['auth_type', 'auth_config']);
        });
    }
};
