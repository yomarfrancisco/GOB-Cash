/**
 * Phase E desk routing AI flags.
 * Hold/convert stay off until legal review.
 */

export function deskRoutingAiEnabled(): boolean {
  const v = String(process.env.DESK_ROUTING_AI_ENABLED || 'true').toLowerCase()
  return v !== '0' && v !== 'false' && v !== 'off'
}

/** Hold rands / convert reward → USDC. Off in production until legal clears. */
export function deskAiHoldConvertEnabled(): boolean {
  const v = String(process.env.DESK_AI_HOLD_CONVERT_ENABLED || 'false').toLowerCase()
  return v === '1' || v === 'true' || v === 'on'
}
