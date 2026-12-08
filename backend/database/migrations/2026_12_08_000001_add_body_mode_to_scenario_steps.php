<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * How a step's `body` is read (UX-workflow-file-upload): `multipart` is a list of Form-data parts (a File
     * part keeps its key and file name, never the file), `binary` is `{"file_name": …}`, `form` and `raw` are the
     * JSON body as before. Null on every existing step, which keeps its body as it is.
     */
    public function up(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->string('body_mode')->nullable()->after('body');
        });
    }

    public function down(): void
    {
        Schema::table('scenario_steps', function (Blueprint $table) {
            $table->dropColumn('body_mode');
        });
    }
};
