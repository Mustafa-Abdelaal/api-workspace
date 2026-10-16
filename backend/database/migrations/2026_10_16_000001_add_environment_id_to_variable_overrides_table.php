<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** A personal override can target one environment (VAR-01): the key becomes
 *  (project, user, environment, key). Existing rows keep `environment_id = NULL`, which
 *  means "every environment of the project", so they resolve exactly as before. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('variable_overrides', function (Blueprint $table) {
            $table->foreignUlid('environment_id')
                ->nullable()
                ->after('user_id')
                ->constrained()
                ->cascadeOnDelete();
        });

        // MySQL treats NULLs in a unique index as distinct, so an index on environment_id itself
        // would allow any number of all-environments rows per key. `environment_scope` is the
        // environment id, or '' for all environments, and the unique index uses it instead —
        // the database, not just a validate-then-insert check, keeps one row per scope and key.
        // Virtual, not stored: MySQL rejects a stored generated column whose base column has an
        // ON DELETE CASCADE foreign key (error 1215).
        Schema::table('variable_overrides', function (Blueprint $table) {
            $table->char('environment_scope', 26)
                ->virtualAs("IFNULL(`environment_id`, '')")
                ->after('environment_id');
        });

        // The new unique index is added before the old one goes: the old one is also the
        // index MySQL uses for the `project_id` foreign key, and both start with project_id.
        Schema::table('variable_overrides', function (Blueprint $table) {
            // Named by hand: the generated name is past MySQL's 64-character limit.
            $table->unique(['project_id', 'user_id', 'environment_scope', 'key'], 'variable_overrides_scope_key_unique');
            $table->dropUnique(['project_id', 'user_id', 'key']);
        });
    }

    public function down(): void
    {
        // Environment-specific overrides can't be represented without the column, and would
        // collide with the restored (project, user, key) index.
        DB::table('variable_overrides')->whereNotNull('environment_id')->delete();

        Schema::table('variable_overrides', function (Blueprint $table) {
            $table->unique(['project_id', 'user_id', 'key']);
            $table->dropUnique('variable_overrides_scope_key_unique');
            $table->dropColumn('environment_scope');
            $table->dropConstrainedForeignId('environment_id');
        });
    }
};
