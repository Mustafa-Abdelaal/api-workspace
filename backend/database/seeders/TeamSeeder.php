<?php

namespace Database\Seeders;

use App\Models\Team;
use Illuminate\Database\Seeder;

class TeamSeeder extends Seeder
{
    public function run(): void
    {
        Team::query()->firstOrCreate(['name' => 'Backend']);
        Team::query()->firstOrCreate(['name' => 'Frontend']);
        Team::query()->firstOrCreate(['name' => 'QA']);
    }
}
