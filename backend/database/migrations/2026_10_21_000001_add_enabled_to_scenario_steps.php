<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** A step a run skips (UX-workflow-postman-runner-parity). Every existing step stays enabled. */
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->boolean('enabled')->default(true)->after('blocking');
        });
    }

    public function down(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropColumn('enabled');
        });
    }
};
