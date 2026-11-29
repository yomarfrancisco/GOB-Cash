export const VAULT_WITHDRAW_REQUEST_EVENT = 'gob:vault-withdraw-request'

export function requestVaultWithdrawFlow() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(VAULT_WITHDRAW_REQUEST_EVENT))
}
