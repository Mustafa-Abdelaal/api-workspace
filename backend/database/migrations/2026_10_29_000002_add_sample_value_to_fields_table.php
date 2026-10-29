<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A field's generated sample (UX-sync-sample-values): the plausible value the OpenAPI import makes up
 *  from the field's format, name and constraints when the document gives no `example` or `default`,
 *  stored as text. Source layer, never written through the field API. Additive and nullable; no
 *  existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->text('sample_value')->nullable()->after('enum_labels');
        });
    }

    public function down(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->dropColumn('sample_value');
        });
    }
};
