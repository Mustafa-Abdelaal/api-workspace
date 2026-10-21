<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** What the OpenAPI document says about each query parameter (UX-run-query-params-no-metadata): a
 *  list of `{key, description, type, required, enum_values, enum_labels, example, default_value}`.
 *  Source layer, written by imports only, never through the endpoint API. Additive and nullable;
 *  no existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->json('query_param_docs')->nullable()->after('query_params');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn('query_param_docs');
        });
    }
};
