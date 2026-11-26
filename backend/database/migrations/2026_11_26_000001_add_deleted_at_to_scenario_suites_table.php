<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** A deleted Workflow is kept for a day so Undo can bring it back with its steps and run history. */
    public function up(): void
    {
        Schema::table('scenario_suites', function (Blueprint $table) {
            $table->softDeletes()->after('updated_at');
        });
    }

    public function down(): void
    {
        Schema::table('scenario_suites', function (Blueprint $table) {
            $table->dropSoftDeletes();
        });
    }
};
