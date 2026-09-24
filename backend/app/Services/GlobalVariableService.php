<?php

namespace App\Services;

use App\DataTransferObjects\GlobalVariableDTO;
use App\Models\GlobalVariable;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class GlobalVariableService extends BaseService
{
    public function __construct(private readonly GlobalVariable $globalVariable) {}

    public function getModel(): Model
    {
        return $this->globalVariable;
    }

    public function list(User $user): Collection
    {
        return $this->getQuery()
            ->where('user_id', $user->id)
            ->orderBy('created_at')
            ->get();
    }

    public function create(User $user, GlobalVariableDTO $dto): GlobalVariable
    {
        $this->validateBeforeCreate($user, $dto);

        return $user->globalVariables()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): GlobalVariable
    {
        /** @var GlobalVariable */
        return $this->getQuery()
            ->where('user_id', $user->id)
            ->findOrFail($id);
    }

    public function update(GlobalVariable $globalVariable, GlobalVariableDTO $dto): GlobalVariable
    {
        $this->validateBeforeUpdate($globalVariable, $dto);
        $globalVariable->update($dto->toArray());

        return $globalVariable;
    }

    public function delete(GlobalVariable $globalVariable): void
    {
        $globalVariable->delete();
    }

    protected function validateBeforeCreate(User $user, GlobalVariableDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('global_variables', 'key')->where('user_id', $user->id),
            ],
        ]);
    }

    protected function validateBeforeUpdate(GlobalVariable $globalVariable, GlobalVariableDTO $dto): void
    {
        if (! array_key_exists('key', $dto->toArray())) {
            return;
        }

        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('global_variables', 'key')
                    ->where('user_id', $globalVariable->user_id)
                    ->ignore($globalVariable->id),
            ],
        ]);
    }
}
