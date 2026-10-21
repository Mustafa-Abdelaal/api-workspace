<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** An enum field's value labels (UX-sync-enum-labels): one label or null per `enum_values` entry, in
 *  the same order, read by the OpenAPI import from `x-enum-descriptions`/`x-enum-varnames`. Source
 *  layer, never written through the field API. Additive and nullable; no existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->json('enum_labels')->nullable()->after('enum_values');
        });
    }

    public function down(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->dropColumn('enum_labels');
        });
    }
};
