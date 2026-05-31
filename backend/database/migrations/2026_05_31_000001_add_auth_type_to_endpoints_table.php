<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->string('auth_type', 20)->default('inherit')->after('auth_required');
            $table->json('auth_config')->nullable()->after('auth_type');
        });

        DB::table('endpoints')->where('auth_required', true)->update(['auth_type' => 'inherit']);
        DB::table('endpoints')->where('auth_required', false)->update(['auth_type' => 'none']);

        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn('auth_required');
        });
    }

    public function down(): void
    {
        Schema::table('endpoints', function (Blueprint $table) {
            $table->boolean('auth_required')->default(false)->after('description');
        });

        DB::table('endpoints')->where('auth_type', '!=', 'none')->update(['auth_required' => true]);
        DB::table('endpoints')->where('auth_type', 'none')->update(['auth_required' => false]);

        Schema::table('endpoints', function (Blueprint $table) {
            $table->dropColumn(['auth_type', 'auth_config']);
        });
    }
};
