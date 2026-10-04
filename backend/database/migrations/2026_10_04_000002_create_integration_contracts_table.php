<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Each push source's current contract (ADR 031 §2): one row per (integration, environment), where a
 *  null environment is the Manual push. MySQL lets the unique index hold several nulls, so the
 *  application keeps the Manual push to one row under the project lock (ADR 001's pattern). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('integration_contracts', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('project_integration_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('environment_id')->nullable()->constrained()->cascadeOnDelete();
            $table->json('contract');
            $table->json('source')->nullable();
            $table->json('summary')->nullable();
            $table->timestamp('synced_at');
            $table->timestamps();

            $table->unique(['project_integration_id', 'environment_id'], 'integration_contracts_source_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('integration_contracts');
    }
};
