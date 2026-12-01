import "server-only";
import type { CollabChain } from "./config";

// Which partner NFTs a wallet holds, read live from each chain (ERC-721 balanceOf). Same as the Mochi site.
const RPC: Record<CollabChain, string> = {
  ethereum: process.env.ETHEREUM_RPC_URL || "https://ethereum-rpc.publicnode.com",
  robinhood: process.env.ROBINHOOD_RPC_URL || "https://rpc.mainnet.chain.robinhood.com",
};

async function balanceOfOnce(chain: CollabChain, contract: string, wallet: string) {
  const data = "0x70a08231" + wallet.slice(2).toLowerCase().padStart(64, "0");
  const res = await fetch(RPC[chain], {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: contract, data }, "latest"] }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const j = await res.json();
  if (j.error || typeof j.result !== "string") throw new Error(j.error?.message ?? `rpc ${res.status}`);
  return BigInt(j.result === "0x" ? 0 : j.result);
}

/** How many NFTs of `contract` the wallet holds. One retry: public RPCs drop the odd request. Throws if the chain is down. */
export async function nftBalance(chain: CollabChain, contract: string, wallet: string) {
  try {
    return await balanceOfOnce(chain, contract, wallet);
  } catch {
    return balanceOfOnce(chain, contract, wallet);
  }
}
