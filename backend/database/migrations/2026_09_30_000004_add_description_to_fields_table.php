<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A field's description (ADR 027 §6, kept by ADR 028 §6): the OpenAPI import writes the schema's
 *  description and its constraints in readable form (`format: date · max 255`). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->text('description')->nullable()->after('example');
        });
    }

    public function down(): void
    {
        Schema::table('fields', function (Blueprint $table) {
            $table->dropColumn('description');
        });
    }
};
