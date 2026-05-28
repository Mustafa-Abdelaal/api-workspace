<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('endpoint_examples', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('endpoint_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->json('request_headers')->nullable();
            $table->json('request_query_params')->nullable();
            $table->json('request_body')->nullable();
            $table->integer('response_status_code')->nullable();
            $table->json('response_body')->nullable();
            $table->integer('order')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('endpoint_examples');
    }
};
