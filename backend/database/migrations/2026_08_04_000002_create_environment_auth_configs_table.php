<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('environment_auth_configs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('environment_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignUlid('login_endpoint_id')->nullable()->constrained('endpoints')->nullOnDelete();
            $table->string('token_path')->nullable();
            $table->string('username')->nullable();
            $table->string('password')->nullable();
            $table->string('token_variable_key')->default('access_token');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('environment_auth_configs');
    }
};
