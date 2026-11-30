/**
 * Feature flags for controlling experimental or performance-sensitive features
 */

// Graph edges feature flag
// TODO: Move graphEdges creation to Cloud Functions before enabling
export const GRAPH_EDGES_ENABLED = false

// Ghost quality computation feature flag
// TODO: Move ghost quality computation to Cloud Functions before enabling
export const GHOST_QUALITY_ENABLED = false

/** Phase E: desk routing AI pairing + split tools (hold/convert still off server-side). */
export const DESK_ROUTING_AI_ENABLED =
  process.env.NEXT_PUBLIC_DESK_ROUTING_AI !== '0' &&
  process.env.NEXT_PUBLIC_DESK_ROUTING_AI !== 'false'

/** Hold rands / convert reward — off until legal review. */
export const DESK_AI_HOLD_CONVERT_ENABLED =
  process.env.NEXT_PUBLIC_DESK_AI_HOLD_CONVERT === '1' ||
  process.env.NEXT_PUBLIC_DESK_AI_HOLD_CONVERT === 'true'

