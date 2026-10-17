<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Personal sync codes (ADR 037 §2): each member who may edit the project holds at most one code
 *  per integration. Only the hash is stored; the `pbu_` prefix tells it apart from the project
 *  code's `pbi_`. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('integration_user_tokens', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('project_integration_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('user_id')->constrained()->cascadeOnDelete();
            $table->char('token_hash', 64)->unique();
            $table->char('token_last_four', 4);
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();

            $table->unique(['project_integration_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('integration_user_tokens');
    }
};
