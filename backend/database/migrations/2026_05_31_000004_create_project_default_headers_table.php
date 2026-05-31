<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_default_headers', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('project_id')
                ->constrained()
                ->cascadeOnDelete();
            $table->string('key', 500);
            $table->string('value', 2000);
            $table->integer('order')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_default_headers');
    }
};
