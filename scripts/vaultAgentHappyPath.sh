#!/usr/bin/env bash
# Manual vault-agent smoke path. Pairing code from Earn → Copy prompt.
set -euo pipefail

BASE="${VAULT_MCP_URL:-https://www.mozpaga.xyz/api/vault/mcp}"
CODE="${1:-}"
NAME="${2:-Cursor}"
AMOUNT="${AMOUNT_USDC:-10}"

if [[ -z "$CODE" ]]; then
  echo "Usage: $0 <PAIRING-CODE> [Cursor|OpenClaw|Claude Code]"
  echo "Example: $0 ABCD-EFGH Cursor"
  exit 1
fi

echo "== GET $BASE =="
curl -sS "$BASE" | head -c 500
echo
echo

echo "== pair =="
PAIR=$(curl -sS -X POST "$BASE" \
  -H 'content-type: application/json' \
  -d "{\"tool\":\"pair\",\"code\":\"$CODE\",\"name\":\"$NAME\"}")
echo "$PAIR" | head -c 800
echo
KEY=$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("api_key") or "")' <<<"$PAIR")
if [[ -z "$KEY" ]]; then
  echo "No api_key in pair response — stop here and fix pairing."
  exit 1
fi
echo "api_key …${KEY: -4}"

auth=(-H "authorization: Bearer $KEY" -H 'content-type: application/json')

for tool in get_mandate get_capacity get_position get_terms; do
  echo
  echo "== $tool =="
  curl -sS -X POST "$BASE" "${auth[@]}" -d "{\"tool\":\"$tool\"}" | head -c 1200
  echo
done

echo
echo "== deposit_instructions amountUsdc=$AMOUNT =="
echo "(No SIWS — returns treasury + solanaPayUrl. Tell the human to fund that address / open the URL in Phantom.)"
curl -sS -X POST "$BASE" "${auth[@]}" \
  -d "{\"tool\":\"deposit_instructions\",\"amountUsdc\":$AMOUNT}" | head -c 1200
echo
echo
echo "Next: pay solanaPayUrl from the agent wallet, register_agent_wallet with SIWS if needed, then get_position / request_withdrawal."
echo "See docs/vault-agent-cursor-setup.md"
