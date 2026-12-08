<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // The person's `sub` in iSupply IAM (ADR 040 §3).
            $table->string('iam_subject_id', 64)->nullable()->unique()->after('email');
            // An account created by its first IAM sign-in has no password.
            $table->string('password')->nullable()->change();
        });
    }

    public function down(): void
    {
        // An empty hash matches no password, so passwordless accounts stay closed.
        DB::table('users')->whereNull('password')->update(['password' => '']);

        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['iam_subject_id']);
            $table->dropColumn('iam_subject_id');
            $table->string('password')->nullable(false)->change();
        });
    }
};
