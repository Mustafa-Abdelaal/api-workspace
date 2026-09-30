<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** One integration per project (ADR 028 §1): a push is the whole document for its project,
 *  so a second integration would mark the first one's endpoints removed on every push. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_integrations', function (Blueprint $table) {
            $table->unique('project_id');
        });
    }

    public function down(): void
    {
        // MySQL dropped the foreign key's own index when the unique one took its place, so the
        // key needs a plain index back before the unique one can go.
        Schema::table('project_integrations', function (Blueprint $table) {
            $table->index('project_id');
            $table->dropUnique(['project_id']);
        });
    }
};
