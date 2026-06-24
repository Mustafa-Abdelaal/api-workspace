<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->string('request_method', 10)->nullable()->after('name');
            $table->string('request_url', 2048)->nullable()->after('request_method');
        });
    }

    public function down(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->dropColumn(['request_method', 'request_url']);
        });
    }
};
