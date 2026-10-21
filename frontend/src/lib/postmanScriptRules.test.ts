import { describe, it, expect } from 'vitest'
import { rulesFromPostmanScript } from './postmanScriptRules'

describe('rulesFromPostmanScript', () => {
  it('turns the login-token line into an environment rule, with nothing left over', () => {
    expect(rulesFromPostmanScript("pm.environment.set('accessToken', pm.response.json().token);")).toEqual({
      rules: [{ json_path: 'token', variable_key: 'accessToken', scope: 'env' }],
      hasOtherCode: false,
    })
  })

  it('reads through a `pm.response.json()` alias and its accessors', () => {
    const code = [
      '// Save the token for the other requests',
      'var jsonData = pm.response.json();',
      'pm.environment.set("token", jsonData.data["access_token"]);',
      "pm.collectionVariables.set('userId', jsonData.data.user.id)",
      "pm.globals.set('firstOrder', jsonData.orders[0].id);",
      "pm.variables.set('refresh', jsonData['refresh_token']);",
    ].join('\n')
    expect(rulesFromPostmanScript(code)).toEqual({
      rules: [
        { json_path: 'data.access_token', variable_key: 'token', scope: 'env' },
        { json_path: 'data.user.id', variable_key: 'userId', scope: 'env' },
        { json_path: 'orders.0.id', variable_key: 'firstOrder', scope: 'global' },
        { json_path: 'refresh_token', variable_key: 'refresh', scope: 'env' },
      ],
      hasOtherCode: false,
    })
  })

  it('reads the legacy postman.set…Variable calls and JSON.parse(responseBody)', () => {
    const code = [
      'const body = JSON.parse(responseBody);',
      'postman.setEnvironmentVariable("token", body.token);',
      'postman.setGlobalVariable("sessionId", JSON.parse(responseBody).session.id);',
    ].join('\n')
    expect(rulesFromPostmanScript(code).rules).toEqual([
      { json_path: 'token', variable_key: 'token', scope: 'env' },
      { json_path: 'session.id', variable_key: 'sessionId', scope: 'global' },
    ])
  })

  it('keeps everything else as other code, and makes no rule from it', () => {
    const code = [
      'pm.test("status is 200", () => pm.response.to.have.status(200));',
      'if (pm.response.code === 200) {',
      "  pm.environment.set('token', pm.response.json().token);",
      '}',
      "pm.environment.set('sentAt', Date.now());",
    ].join('\n')
    expect(rulesFromPostmanScript(code)).toEqual({
      rules: [{ json_path: 'token', variable_key: 'token', scope: 'env' }],
      hasOtherCode: true,
    })
  })

  it('makes no rule from the whole body, a key holding a dot, or a value read some other way', () => {
    const code = [
      'var jsonData = pm.response.json();',
      "pm.environment.set('all', jsonData);",
      "pm.environment.set('odd', jsonData['a.b']);",
      "pm.environment.set('header', pm.response.headers.get('X-Token'));",
    ].join('\n')
    expect(rulesFromPostmanScript(code)).toEqual({ rules: [], hasOtherCode: true })
  })

  it('leaves a script that only parses the body as other code', () => {
    expect(rulesFromPostmanScript('var jsonData = pm.response.json();')).toEqual({ rules: [], hasOtherCode: true })
  })

  it('writes each rule once', () => {
    const code = "pm.environment.set('token', pm.response.json().token);\npm.environment.set('token', pm.response.json().token);"
    expect(rulesFromPostmanScript(code).rules).toHaveLength(1)
  })

  it('ignores setters inside // and /* */ comments, but keeps a // inside a string', () => {
    const code = [
      "// pm.environment.set('token', pm.response.json().token);",
      "/* pm.globals.set('old', pm.response.json().old);",
      "   pm.environment.set('older', pm.response.json().older); */",
      "pm.environment.set('next', pm.response.json().next); // e.g. 'https://api.example.test/next'",
    ].join('\n')
    expect(rulesFromPostmanScript(code)).toEqual({
      rules: [{ json_path: 'next', variable_key: 'next', scope: 'env' }],
      hasOtherCode: false,
    })
    expect(rulesFromPostmanScript("pm.environment.set('url', 'https://x.test'); // pm.environment.set('a', pm.response.json().a)"))
      .toEqual({ rules: [], hasOtherCode: true })
  })

  it('reads no alias whose right-hand side goes past the response JSON', () => {
    const code = "var data = pm.response.json().data;\npm.environment.set('token', data.token);"
    expect(rulesFromPostmanScript(code)).toEqual({ rules: [], hasOtherCode: true })
    const continued = "var data = pm.response.json()\n  .data\npm.environment.set('token', data.token);"
    expect(rulesFromPostmanScript(continued)).toEqual({ rules: [], hasOtherCode: true })
  })

  it('reads no alias that is assigned again', () => {
    const code = "var j = pm.response.json();\nj = j.data;\npm.environment.set('token', j.token);"
    expect(rulesFromPostmanScript(code)).toEqual({ rules: [], hasOtherCode: true })
  })

  it("reads an alias declared again with the response JSON, as Postman's snippets do", () => {
    const code = [
      'var jsonData = pm.response.json();',
      'pm.test("Your test name", function () {',
      '    var jsonData = pm.response.json();',
      '    pm.expect(jsonData.value).to.eql(100);',
      '});',
      "pm.environment.set('token', jsonData.token);",
    ].join('\n')
    expect(rulesFromPostmanScript(code)).toEqual({
      rules: [{ json_path: 'token', variable_key: 'token', scope: 'env' }],
      hasOtherCode: true,
    })
  })

  it('reads postman.setEnvironmentVariable straight from the response', () => {
    expect(rulesFromPostmanScript('postman.setEnvironmentVariable("token", JSON.parse(responseBody).auth.token);')).toEqual({
      rules: [{ json_path: 'auth.token', variable_key: 'token', scope: 'env' }],
      hasOtherCode: false,
    })
  })

  it('keeps calls past the backend limits as other code', () => {
    const many = Array.from({ length: 51 }, (_, i) => `pm.environment.set('v${i}', pm.response.json().f${i});`).join('\n')
    const capped = rulesFromPostmanScript(many)
    expect(capped.rules).toHaveLength(50)
    expect(capped.rules.at(-1)).toEqual({ json_path: 'f49', variable_key: 'v49', scope: 'env' })
    expect(capped.hasOtherCode).toBe(true)

    const withDuplicates = [
      ...Array.from({ length: 49 }, (_, i) => `pm.environment.set('v${i}', pm.response.json().f${i});`),
      "pm.environment.set('v0', pm.response.json().f0);",
      "pm.environment.set('v1', pm.response.json().f1);",
      "pm.environment.set('last', pm.response.json().last);",
    ].join('\n')
    const deduped = rulesFromPostmanScript(withDuplicates)
    expect(deduped.rules).toHaveLength(50)
    expect(deduped.rules.at(-1)).toEqual({ json_path: 'last', variable_key: 'last', scope: 'env' })
    expect(deduped.hasOtherCode).toBe(false)
    // A repeat of a saved rule after the cap is reached is still that rule, not other code.
    const fullThenRepeat = [
      ...Array.from({ length: 50 }, (_, i) => `pm.environment.set('v${i}', pm.response.json().f${i});`),
      "pm.environment.set('v0', pm.response.json().f0);",
    ].join('\n')
    expect(rulesFromPostmanScript(fullThenRepeat)).toMatchObject({ hasOtherCode: false })

    const longPath = `pm.environment.set('token', pm.response.json().${'a'.repeat(1025)});`
    expect(rulesFromPostmanScript(longPath)).toEqual({ rules: [], hasOtherCode: true })
    const longKey = `pm.environment.set('${'k'.repeat(256)}', pm.response.json().token);`
    expect(rulesFromPostmanScript(longKey)).toEqual({ rules: [], hasOtherCode: true })
    expect(rulesFromPostmanScript("pm.environment.set('  ', pm.response.json().token);")).toEqual({ rules: [], hasOtherCode: true })
  })

  it('blanks an unclosed comment run in linear time', () => {
    const started = performance.now()
    expect(rulesFromPostmanScript('/* a '.repeat(40_000))).toEqual({ rules: [], hasOtherCode: false })
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('has no rules and no code for an empty script', () => {
    expect(rulesFromPostmanScript('  \n// nothing here\n')).toEqual({ rules: [], hasOtherCode: false })
  })
})
