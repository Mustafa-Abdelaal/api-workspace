<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** How an endpoint returns its Resource (ADR 030 §1): one object, a list, or a paginator response,
 *  and whether it sits under `data`. Until now `resource_id` described the whole body, so every
 *  endpoint that already links a Resource keeps that meaning (`response_wrapped = false`); new
 *  endpoints get Laravel's default, wrapped. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->string('response_shape', 16)->default('single')->after('resource_id');
            $table->boolean('response_wrapped')->default(true)->after('response_shape');
        });

        DB::table('endpoints')->whereNotNull('resource_id')->update(['response_wrapped' => false]);
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn(['response_shape', 'response_wrapped']);
        });
    }
};
