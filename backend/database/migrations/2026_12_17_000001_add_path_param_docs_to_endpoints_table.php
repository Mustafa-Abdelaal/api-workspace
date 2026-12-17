<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** What the OpenAPI document says about each path parameter (UX-path-param-metadata), in the shape
 *  of `query_param_docs`, in path order. Source layer, written by imports only, never through the
 *  endpoint API. Additive and nullable; no existing row is touched. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->json('path_param_docs')->nullable()->after('path_params');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn('path_param_docs');
        });
    }
};
