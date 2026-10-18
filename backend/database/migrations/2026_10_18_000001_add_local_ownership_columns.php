<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Private local environments (ADR 037 §3, F21): `environments.owner_id` (null: shared; set: the
 *  member's own `local`), `local_owner_id` on endpoints and Resources that exist only in that
 *  member's local contract, and the environment a Workflow run used, written by the client
 *  (ADR 037 §6.2). Additive and nullable; existing rows stay shared. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('environments', function (Blueprint $table) {
            $table->foreignUlid('owner_id')->nullable()->after('project_id')->constrained('users')->cascadeOnDelete();
        });
        Schema::table('endpoints', function (Blueprint $table) {
            $table->foreignUlid('local_owner_id')->nullable()->after('source_removed_at')->constrained('users')->cascadeOnDelete();
        });
        Schema::table('resources', function (Blueprint $table) {
            // Not a cascade: `endpoints.resource_id` and `resources.parent_id` restrict deletes, so
            // deleting an account must not depend on the order MySQL cascades in. Removing a member
            // deletes their local-only Resources explicitly (ProjectMemberService::delete).
            $table->foreignUlid('local_owner_id')->nullable()->after('source_key')->constrained('users')->nullOnDelete();
        });
        Schema::table('scenario_runs', function (Blueprint $table) {
            $table->string('environment_name')->nullable()->after('created_by');
        });
    }

    public function down(): void
    {
        Schema::table('scenario_runs', function (Blueprint $table) {
            $table->dropColumn('environment_name');
        });
        Schema::table('resources', function (Blueprint $table) {
            $table->dropConstrainedForeignId('local_owner_id');
        });
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropConstrainedForeignId('local_owner_id');
        });
        Schema::table('environments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('owner_id');
        });
    }
};
