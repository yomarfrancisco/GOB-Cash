/**
 * Firebase Cloud Functions entry point
 * 
 * Exports:
 * - onContactWrite: Triggered when contacts are written
 * - recomputeGhostQuality: Scheduled function to recompute ghost quality scores
 */

import * as admin from 'firebase-admin'

// Initialize Firebase Admin
admin.initializeApp()
// Firestore rejects `undefined` anywhere in a document; drop such keys instead of failing the write.
admin.firestore().settings({ ignoreUndefinedProperties: true })

// Export functions
export { onContactWrite } from './onContactWrite'
export { recomputeGhostQuality } from './recomputeGhostQuality'
export { repairMyHandle } from './repairMyHandle'
export { onUserWrite, directory_syncMyRecord } from './syncDirectoryForUser'
export { syncUserToGlobalContacts } from './syncUserToGlobalContacts'

// Export transaction functions
export { tx_createBankDepositRequest } from './tx/createBankDepositRequest'
export { tx_createPaymentAndSettle } from './tx/createPaymentAndSettle'
export { tx_userMarkDepositSent } from './tx/userMarkDepositSent'
export { onTxActionCreate } from './tx/onTxActionCreate'
export { tx_receiverConfirmDeposit } from './tx/receiverConfirmDeposit'
export { tx_creditAndLock } from './tx/creditAndLock'
export { tx_unlockSweep } from './tx/unlockSweep'
export { tx_appendUserMessage } from './tx/appendUserMessage'
export { tx_appendSambaMessage } from './tx/appendSambaMessage'
export { tx_appendEmaMessage } from './tx/appendEmaMessage'
// export { onDepositSentEmail } from './tx/onDepositSentEmail' // Disabled - email now sent from onTxActionCreate and tx_userMarkDepositSent
export { tx_setWithdrawalAddress } from './tx/setWithdrawalAddress'
export { tx_setWithdrawalAddressCandidate } from './tx/setWithdrawalAddressCandidate'
export { tx_userConfirmWithdrawal } from './tx/userConfirmWithdrawal'
export { tx_sendUsdtTron } from './tx/sendUsdtTron'
export { tx_timeoutSweep } from './tx/timeoutSweep'
export { tx_raiseDispute } from './tx/raiseDispute'
export { resetMyBalances } from './resetMyBalances'
export { admin_backfillDirectory } from './admin/backfillDirectory'
export { seedCoreAgentBalance } from './admin/seedCoreAgentBalance'
export { setCoreAgentBalance } from './admin/setCoreAgentBalance'
export { wallet_ensureTronAddress } from './tx/ensureTronAddress'
export { tx_withdrawTronUSDT } from './tx/withdrawTronUsdt'
export { getWithdrawalProof } from './tx/getWithdrawalProof'
export { tx_createBankWithdrawalRequest, onBankWithdrawalCreated } from './tx/createBankWithdrawalRequest'
export { getBankWithdrawalProof } from './tx/getBankWithdrawalProof'
export { tx_createInternalConversion } from './tx/createInternalConversion'
export { tx_settleEnRouteSweep } from './tx/enRouteSettle'
export { tx_dailyLiquidZarPayout } from './treasury/liquidZarCycle'
export { tx_drainLiquidityQueues } from './treasury/liquidityOpen'
export { ops_sendResidualEftBankEmailTest } from './treasury/residualEftBankEmail'
export { admin_publishLiquidityStatus, admin_getLiquidityStrip } from './treasury/liquidityStatus'
export { onTreasuryReserveWrite } from './treasury/onTreasuryReserveWrite'
export { onCashMznWalletWrite } from './treasury/onCashMznWrite'
export {
  desk_submitPayoutBankDetails,
  desk_savePayoutAccountAndPay,
  ops_confirmFirstPayout,
} from './treasury/firstPayoutFlow'
export {
  autonomousSettlementEvery5Minutes,
  autonomousSettlementWatchdog,
} from './settlement/autonomousDailySettlement'
export { getConversionProof } from './tx/getConversionProof'
export { getSettlementInvoiceProof } from './tx/getSettlementInvoiceProof'
export { collectHourlyMznZar } from './fx/collectHourlyMznZar'
export { admin_recordRealisedRate } from './fx/recordRealisedRateAdmin'
export { onDepositProofWrite, tx_confirmDepositProof } from './tx/onDepositProofWrite'
export {
  sendWeeklySettlementStatements,
  tx_sendMyWeeklySettlementStatement,
  getWeeklySettlementProof,
} from './tx/sendWeeklySettlementStatement'
export {
  sendMonthlySettlementStatements,
  tx_sendMyMonthlySettlementStatement,
  getMonthlySettlementProof,
} from './tx/sendMonthlySettlementStatement'
export { inbound_bankMail, inbound_archiveBankMail, inbound_backfillFnb } from './inbound/inboundBankMail'
export {
  admin_startConversionRoutingTest,
  admin_ensureConversionRoutingTest,
  admin_confirmConversionRoutingCycle,
  admin_resumeRoutingCycle,
  admin_getConversionRoutingStatus,
  admin_submitConversionRoutingFeedback,
  admin_simulateNextDeskDay,
  admin_simulateNext72hDesk,
  admin_exitDeskPlan,
} from './tx/adminConversionRouting'
export { auth_twilioSendOtp, auth_twilioVerifyOtp } from './auth/twilioPhoneAuth'
export {
  vault_createUsdcSupply,
  vault_checkUsdcSupply,
  vault_pollUsdcSupplies,
} from './vault/solanaUsdcSupply'
export {
  vault_requestUsdcWithdrawal,
  vault_markUsdcWithdrawalPaid,
  vault_alertUsdcWithdrawalSla,
} from './vault/usdcWithdrawal'
export { vault_setSafetyConfig, vault_getSafetyConfig } from './vault/vaultSafety'
export { vault_recordEarnOnboarding } from './vault/earnOnboarding'
export {
  vault_createAgentPairing,
  vault_setAgentStatus,
  vault_revokeAgent,
  vault_updateAgentMandate,
  vault_completePendingSiws,
  vault_alignPendingSiwsOrigin,
  vault_mcpEarnAgent,
  vault_expireAgentPairings,
} from './vault/earnAgent'
export {
  vault_commitCapitalCycle,
  vault_settleCapitalCycle,
  vault_capitalMetrics,
} from './vault/capitalOps'
export {
  vault_commitCapitalFromDesk,
  vault_settleCapitalAtReturn,
  vault_runDeskCapitalCommit,
  vault_runDeskCapitalSettle,
  vault_bookCorridorMargin,
} from './vault/capitalCycleJobs'
export {
  desk_createAgentPairing,
  desk_setAgentStatus,
  desk_revokeAgent,
  desk_mcpRoutingAgent,
  desk_expireAgentPairings,
} from './desk/routingAgent'
export { desk_chatgptActions } from './desk/chatgptActions'
export {
  vault_goalProofs,
  vault_writeGoalSnapshot,
  public_vaultProofs,
  vault_writeGoalSnapshotDaily,
} from './vault/goalProofsOps'
export { vault_writeFloatSnapshot } from './vault/vaultFloatSnapshot'
export { vault_collectMarketData } from './vault/marketDataCollectors'

