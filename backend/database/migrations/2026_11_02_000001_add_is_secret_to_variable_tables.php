<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** VAR-SECRET-FLAG: an explicit Secret switch on every kind of variable. Null means "not set":
 *  the client keeps guessing from the variable's name, exactly as before, so no existing row
 *  changes how it is masked. True always masks; false is the owner's explicit "this is not a
 *  secret". Additive and nullable; no existing row is touched. */
return new class extends Migration
{
    private const TABLES = ['environment_variables', 'project_variables', 'global_variables', 'variable_overrides'];

    public function up(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->boolean('is_secret')->nullable()->after('value');
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->dropColumn('is_secret');
            });
        }
    }
};
