<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** DEFAULT-LOGIN-EXTRA-FIELDS: extra fixed body fields a login sends next to its username and
 *  password (a list of key/value rows, values may hold variables). Additive and nullable;
 *  no existing login changes what it sends. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('auth_logins', function (Blueprint $table) {
            $table->json('extra_fields')->nullable()->after('password_field');
        });
    }

    public function down(): void
    {
        Schema::table('auth_logins', function (Blueprint $table) {
            $table->dropColumn('extra_fields');
        });
    }
};
