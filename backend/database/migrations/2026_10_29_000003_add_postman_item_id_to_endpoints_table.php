<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The Postman request a synced endpoint was paired with by the "Enrich synced endpoints" import
 *  (ADR 038 §6), so a re-import of the same collection updates the same endpoint instead of matching
 *  again. Team layer, written only by that import. Additive and nullable; no existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->string('postman_item_id', 255)->nullable()->after('field_notes');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn('postman_item_id');
        });
    }
};
