/**
 * Restore mistaken paid-out hides + collapse duplicate routing_plan status cards.
 *
 * Usage:
 *   npx tsx scripts/repairDeskRoutingPlanFeed.ts <userId>
 */
import * as admin from 'firebase-admin'

if (!admin.apps.length) {
  admin.initializeApp({ projectId: 'gobankless-dev' })
}

async function main() {
  const userId = String(process.argv[2] || '').trim()
  if (!userId) {
    console.error('Usage: npx tsx scripts/repairDeskRoutingPlanFeed.ts <userId>')
    process.exit(1)
  }
  const { repairDeskRoutingPlanFeed } = await import('../src/treasury/firstPayoutFlow')
  await repairDeskRoutingPlanFeed(userId)
  console.log(`Repaired desk routing plan feed for ${userId}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
