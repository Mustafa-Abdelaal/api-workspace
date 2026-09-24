<?php

namespace App\DataTransferObjects;

final class ConcurrencyFixtureDTO extends BaseDTO
{
    public function __construct(
        public readonly ?int $slotsRemaining = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            slotsRemaining: $data['slots_remaining'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'slots_remaining' => $this->slotsRemaining,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'slots_remaining' => ['required', 'integer', 'min:1', 'max:1000'],
        ];
    }
}
