<?php

namespace App\Services;

use App\DataTransferObjects\ConcurrencyFixtureDTO;
use App\Models\ConcurrencyFixture;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;

class ConcurrencyFixtureService extends BaseService
{
    public function __construct(private readonly ConcurrencyFixture $concurrencyFixture) {}

    public function getModel(): Model
    {
        return $this->concurrencyFixture;
    }

    public function create(User $user, ConcurrencyFixtureDTO $dto): ConcurrencyFixture
    {
        $this->validateBeforeCreate($dto);

        return $user->concurrencyFixtures()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): ConcurrencyFixture
    {
        /** @var ConcurrencyFixture */
        return $this->getQuery()
            ->where('created_by', $user->id)
            ->findOrFail($id);
    }

    /**
     * Intentionally non-atomic: re-reads the row, checks it, then issues a
     * separate decrement query with no lockForUpdate(). This is a QA fixture
     * built to have a real TOCTOU race under concurrent load (Phase 6 "Race
     * Condition Detection" DOD) — do not "fix" this with locking, that would
     * defeat the fixture's purpose.
     */
    public function claim(ConcurrencyFixture $fixture): bool
    {
        $fresh = $this->getQuery()->findOrFail($fixture->id);

        if ($fresh->slots_remaining < 1) {
            return false;
        }

        $fresh->decrement('slots_remaining');

        return true;
    }

    protected function validateBeforeCreate(ConcurrencyFixtureDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'slots_remaining' => ['required', 'integer', 'min:1', 'max:1000'],
        ]);
    }
}
