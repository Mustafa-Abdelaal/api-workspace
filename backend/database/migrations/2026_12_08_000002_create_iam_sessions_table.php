<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The IAM half of a Login with iSupply session (ADR 040 §2): the encrypted refresh token beside
 *  its Sanctum token, and when IAM is next asked whether the person may still come in. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('iam_sessions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('personal_access_token_id')->unique()->constrained()->cascadeOnDelete();
            $table->text('refresh_token');
            $table->timestamp('refresh_due_at');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('iam_sessions');
    }
};
