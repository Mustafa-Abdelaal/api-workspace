<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Sync deletes for real (ADR 037 §5, §6.4, F22): what a Workflow step or a Login Token Automation
 *  was bound to when sync deleted its endpoint, who dismissed the step's note and when, and which
 *  folders the importer created (only those are removed once empty). Additive; deletes nothing.
 *  Folders that exist today stay `generated = false`: nothing tells them apart from hand-made ones. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->text('detached_from')->nullable()->after('endpoint_id');
            $table->foreignUlid('detached_dismissed_by')->nullable()->after('detached_from')->constrained('users')->nullOnDelete();
            $table->timestamp('detached_dismissed_at')->nullable()->after('detached_dismissed_by');
        });
        Schema::table('environment_auth_configs', function (Blueprint $table) {
            $table->text('login_endpoint_detached_from')->nullable()->after('login_endpoint_id');
        });
        Schema::table('folders', function (Blueprint $table) {
            $table->boolean('generated')->default(false)->after('order');
        });
    }

    public function down(): void
    {
        Schema::table('folders', function (Blueprint $table) {
            $table->dropColumn('generated');
        });
        Schema::table('environment_auth_configs', function (Blueprint $table) {
            $table->dropColumn('login_endpoint_detached_from');
        });
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropConstrainedForeignId('detached_dismissed_by');
            $table->dropColumn(['detached_from', 'detached_dismissed_at']);
        });
    }
};
