<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scenario_runs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('scenario_suite_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('created_by')->constrained('users')->cascadeOnDelete();
            $table->boolean('passed')->nullable();
            $table->timestamp('started_at');
            $table->timestamp('finished_at');
            $table->json('steps');
            $table->json('thread_variables')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scenario_runs');
    }
};
