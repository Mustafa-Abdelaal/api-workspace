<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The response headers an example documents and a response body that isn't JSON (a 429's text,
 *  a CSV, an HTML error page) — UX-examples-text-headers. Additive and nullable: every existing
 *  example keeps its JSON `response_body` and simply has no saved headers. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->json('response_headers')->nullable()->after('response_body');
            $table->longText('response_body_text')->nullable()->after('response_headers');
        });
    }

    public function down(): void
    {
        Schema::table('endpoint_examples', function (Blueprint $table) {
            $table->dropColumn(['response_headers', 'response_body_text']);
        });
    }
};
