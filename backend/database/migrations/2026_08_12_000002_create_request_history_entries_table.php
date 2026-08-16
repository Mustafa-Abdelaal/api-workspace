<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('request_history_entries', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('endpoint_id')->constrained()->cascadeOnDelete();
            $table->string('method', 10);
            $table->string('url', 2048);
            $table->json('request_headers')->nullable();
            $table->longText('request_body')->nullable();
            $table->integer('response_status_code');
            $table->json('response_headers')->nullable();
            $table->longText('response_body')->nullable();
            $table->integer('duration_ms');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('request_history_entries');
    }
};
