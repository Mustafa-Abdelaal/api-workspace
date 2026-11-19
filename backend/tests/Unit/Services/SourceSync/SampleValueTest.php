<?php

namespace Tests\Unit\Services\SourceSync;

use App\Services\SourceSync\SampleValue;
use PHPUnit\Framework\TestCase;

// UX-sync-sample-values: the plausible value made up for a field the document gives no example for.
class SampleValueTest extends TestCase
{
    public function test_a_format_decides_first(): void
    {
        $this->assertSame('user@example.com', SampleValue::for('login', 'string', ['format' => 'email']));
        $this->assertSame('2026-01-15', SampleValue::for('born_on', 'string', ['format' => 'date']));
        $this->assertSame('2026-01-15T09:30:00Z', SampleValue::for('whenever', 'string', ['format' => 'date-time']));
        $this->assertSame('3f2504e0-4f89-41d3-9a0c-0305e82c3301', SampleValue::for('cash_register_id', 'string', ['format' => 'uuid']));
        $this->assertSame('https://example.com', SampleValue::for('callback', 'string', ['format' => 'uri']));
    }

    public function test_a_name_decides_when_there_is_no_format(): void
    {
        $this->assertSame('user@example.com', SampleValue::for('userEmail', 'string', []));
        $this->assertSame('+15551234567', SampleValue::for('phone_number', 'string', []));
        $this->assertSame('1', SampleValue::for('cash_register_id', 'string', []));
        $this->assertSame('Sample note', SampleValue::for('notes', 'string', []));
        $this->assertSame('2026-01-15', SampleValue::for('due_date', 'string', []));
        $this->assertSame('Sample text', SampleValue::for('whatever', 'string', []));
        $this->assertSame(15, SampleValue::for('per_page', 'integer', []));
        $this->assertSame(10.5, SampleValue::for('amount', 'number', []));
        $this->assertSame(10, SampleValue::for('amount', 'integer', []));
        $this->assertSame(1, SampleValue::for('customer_id', 'integer', []));
        $this->assertSame(1, SampleValue::for('count_of_things', 'integer', []));
        $this->assertTrue(SampleValue::for('is_active', 'boolean', []));
        $this->assertFalse(SampleValue::for('flag', 'boolean', []));
    }

    public function test_constraints_are_respected(): void
    {
        $this->assertSame(18, SampleValue::for('level', 'integer', ['minimum' => 18, 'maximum' => 65]));
        $this->assertSame(5, SampleValue::for('per_page', 'integer', ['maximum' => 5]));
        $this->assertSame(101, SampleValue::for('whatever', 'integer', ['exclusiveMinimum' => 100]));
        $this->assertSame(101, SampleValue::for('whatever', 'integer', ['minimum' => 100, 'exclusiveMinimum' => true]));
        $this->assertSame(0.5, SampleValue::for('rate', 'number', ['maximum' => 0.5]));
        $this->assertSame('user', SampleValue::for('email', 'string', ['maxLength' => 4]));
        $this->assertSame('Samp', SampleValue::for('title', 'string', ['maxLength' => 4]));
        $this->assertSame(12, mb_strlen((string) SampleValue::for('code', 'string', ['minLength' => 12])));
    }

    public function test_decimals_multiples_and_impossible_bounds_give_clean_values(): void
    {
        $this->assertSame(3.31, SampleValue::for('weight', 'number', ['exclusiveMinimum' => 3.3]));
        $this->assertSame('3.31', (string) json_encode(SampleValue::for('weight', 'number', ['exclusiveMinimum' => 3.3])));
        $this->assertSame(5, SampleValue::for('qty', 'integer', ['multipleOf' => 5]));
        $this->assertSame(25, SampleValue::for('level', 'integer', ['minimum' => 22, 'multipleOf' => 5]));
        $this->assertSame(10, SampleValue::for('level', 'integer', ['maximum' => 12, 'multipleOf' => 10]));
        $this->assertSame(1.0, SampleValue::for('step', 'number', ['multipleOf' => 0.5]));
        // Minimum above maximum has no valid value; the minimum wins.
        $this->assertSame(50, SampleValue::for('level', 'integer', ['minimum' => 50, 'maximum' => 10]));
    }

    public function test_a_pattern_the_sample_does_not_satisfy_keeps_the_placeholder(): void
    {
        $this->assertNull(SampleValue::for('code', 'string', ['pattern' => '^[0-9]{6}$']));
        $this->assertSame('ABC123', SampleValue::for('code', 'string', ['pattern' => '^[A-Z]{3}[0-9]{3}$']));
        $this->assertNull(SampleValue::for('code', 'string', ['pattern' => '(unclosed']));
    }

    public function test_it_is_deterministic_and_leaves_other_types_to_the_placeholder(): void
    {
        $this->assertSame(SampleValue::for('email', 'string', []), SampleValue::for('email', 'string', []));
        $this->assertNull(SampleValue::for('status', 'enum', []));
        $this->assertNull(SampleValue::for('items', 'array', []));
        $this->assertNull(SampleValue::for('meta', 'object', []));
    }

    public function test_a_request_id_field_gets_a_variable_named_after_it(): void
    {
        $this->assertSame('{{customer_id}}', SampleValue::for('customer_id', 'string', [], true));
        $this->assertSame('{{customer_id}}', SampleValue::for('customerId', 'string', [], true));
        $this->assertSame('{{customer_id}}', SampleValue::for('customer_id', 'integer', [], true));
        $this->assertSame('{{customer_id}}', SampleValue::for('customerId', 'integer', [], true));
        // The variable is request-body only: responses keep `1`.
        $this->assertSame('1', SampleValue::for('customer_id', 'string', []));
        $this->assertSame(1, SampleValue::for('customer_id', 'integer', []));
    }

    public function test_the_id_variable_steps_aside_for_a_bare_id_a_format_a_pattern_or_a_short_max_length(): void
    {
        // A bare `id` collides across endpoints, so it keeps `1` (int 1 for an integer field).
        $this->assertSame('1', SampleValue::for('id', 'string', [], true));
        $this->assertSame(1, SampleValue::for('id', 'integer', [], true));
        // A format still wins: a `uuid`-format `*_id` keeps the fixed uuid sample.
        $this->assertSame('3f2504e0-4f89-41d3-9a0c-0305e82c3301', SampleValue::for('customer_id', 'string', ['format' => 'uuid'], true));
        // A pattern the variable would not satisfy keeps `1`.
        $this->assertSame('1', SampleValue::for('customer_id', 'string', ['pattern' => '^[0-9]+$'], true));
        // A `maxLength` shorter than the variable keeps `1`; one long enough keeps it.
        $this->assertSame('1', SampleValue::for('customer_id', 'string', ['maxLength' => 5], true));
        $this->assertSame('{{customer_id}}', SampleValue::for('customer_id', 'string', ['maxLength' => 20], true));
        // A `minLength` longer than the variable keeps `1` (padded up to the limit); one it fits keeps it.
        $value = SampleValue::for('customer_id', 'string', ['minLength' => 20], true);
        $this->assertSame(20, mb_strlen($value));
        $this->assertStringStartsWith('1', $value);
        $this->assertSame('{{customer_id}}', SampleValue::for('customer_id', 'string', ['minLength' => 10], true));
    }
}
