<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Marks the "From contract" examples an OpenAPI import generates on a synced endpoint
 *  (UX-sync-no-examples, ADR 038 §2): source layer, rewritten by imports only; the example API never
 *  sets it to true, and an update clears it. Additive with a false default, so every existing example stays a saved one. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->boolean('generated')->default(false)->after('contract_snapshot');
        });
    }

    public function down(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->dropColumn('generated');
        });
    }
};
