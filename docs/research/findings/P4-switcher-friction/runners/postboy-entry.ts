// Runs Postboy's own pure import planner (buildImportPlan) on the fixtures: the same code the
// import preview and its "What changes" report use. Network-calling modules are stubbed at bundle time.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildImportPlan, planCounts } from '@/lib/importPostman'
const [, , fixtures, out] = process.argv
const col = JSON.parse(readFileSync(join(fixtures, 'orders.postman_collection.json'), 'utf8'))
const env = JSON.parse(readFileSync(join(fixtures, 'staging.postman_environment.json'), 'utf8'))
const plan = buildImportPlan(col, [env])
writeFileSync(join(out, 'postboy-plan.json'), JSON.stringify(plan, null, 2))
console.log('postboy done', JSON.stringify(planCounts(plan)), 'changes:', plan.changes.length)
import { planPlaceholderNames } from '@/lib/importPostman'
console.log('placeholders (new project):', JSON.stringify(planPlaceholderNames(plan, true)))
