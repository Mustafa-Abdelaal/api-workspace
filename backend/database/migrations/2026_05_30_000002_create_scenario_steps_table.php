<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scenario_steps', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('scenario_suite_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('label');
            $table->string('method');
            $table->string('url', 2048);
            $table->json('headers')->nullable();
            $table->json('body')->nullable();
            $table->json('assertions')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scenario_steps');
    }
};
