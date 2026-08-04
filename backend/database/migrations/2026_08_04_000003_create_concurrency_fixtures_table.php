<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('concurrency_fixtures', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('created_by')->constrained('users')->cascadeOnDelete();
            $table->unsignedInteger('slots_remaining');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('concurrency_fixtures');
    }
};
