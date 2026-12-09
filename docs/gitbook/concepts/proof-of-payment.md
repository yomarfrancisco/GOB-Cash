# Proof of payment

## Public verify page

```text
https://www.mozpaga.xyz/v/{proofId}
```

## Programmatic fetch

```bash
curl -sS "https://www.mozpaga.xyz/api/public/payout-proof?id=PROOF_ID"
```

Publishing proofs is an authenticated app/operator path (`POST /api/payout-proof/publish`), not an agent payout tool.

Vault-related public proofs also exist under `/api/public/proofs` (facility proofs).
