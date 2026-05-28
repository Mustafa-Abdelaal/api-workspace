<?php

namespace Database\Seeders;

use App\Models\Team;
use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    public function run(): void
    {
        Team::query()->firstOrCreate(['name' => 'Backend']);
        Team::query()->firstOrCreate(['name' => 'Frontend']);
        Team::query()->firstOrCreate(['name' => 'QA']);

        User::factory()->create([
            'name' => 'Test User',
            'email' => 'test@example.com',
        ]);
    }
}
