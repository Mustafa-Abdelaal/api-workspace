<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The team's notes on an endpoint (ADR 038 §3, F24c): one note on the endpoint, and notes on its
 *  body fields, query params and headers keyed `body:<dotted path>`, `query:<key>`, `header:<key>`.
 *  Team layer: no OpenAPI import writes them. Additive and nullable; no existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->text('notes')->nullable()->after('description');
            $table->json('field_notes')->nullable()->after('notes');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn(['notes', 'field_notes']);
        });
    }
};
