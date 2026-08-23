<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('environment_auth_configs', function (Blueprint $table) {
            $table->string('username_field')->default('username')->after('username');
            $table->string('password_field')->default('password')->after('password');
        });
    }

    public function down(): void
    {
        Schema::table('environment_auth_configs', function (Blueprint $table) {
            $table->dropColumn(['username_field', 'password_field']);
        });
    }
};
