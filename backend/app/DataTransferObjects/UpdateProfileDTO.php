<?php

namespace App\DataTransferObjects;

final class UpdateProfileDTO extends BaseDTO
{
    public function __construct(
        public readonly string $name,
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'],
        );
    }

    public function toArray(): array
    {
        return [
            'name' => $this->name,
        ];
    }

    public static function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
        ];
    }
}
