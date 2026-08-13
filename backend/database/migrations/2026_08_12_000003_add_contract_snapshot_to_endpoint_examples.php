<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->json('contract_snapshot')->nullable()->after('response_body');
        });
    }

    public function down(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->dropColumn('contract_snapshot');
        });
    }
};
