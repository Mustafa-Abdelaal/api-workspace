<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The other shapes a field's value may have (CONTRACT-EITHER-SHAPE): what the OpenAPI document lists
 *  after the first `oneOf`/`anyOf` branch or `type` entry, which the other columns hold. Source layer,
 *  never written through the field API. Additive and nullable; no existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->json('alternatives')->nullable()->after('sample_value');
        });
    }

    public function down(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->dropColumn('alternatives');
        });
    }
};
