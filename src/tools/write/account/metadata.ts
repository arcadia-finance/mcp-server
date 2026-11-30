import type { PublicClient } from "viem";
import { accountAbi, poolAbi } from "../../../abis/index.js";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as `0x${string}`;

// Reads owner, creditor, numeraire on-chain via multicall.
// Used as fallback when getAccountOverview fails.
export async function readAccountMetadata(
  client: PublicClient,
  accountAddress: `0x${string}`,
): Promise<{ owner: `0x${string}`; creditor: `0x${string}`; numeraire: `0x${string}` }> {
  const results = await client.multicall({
    contracts: [
      { address: accountAddress, abi: accountAbi, functionName: "owner" },
      { address: accountAddress, abi: accountAbi, functionName: "creditor" },
      { address: accountAddress, abi: accountAbi, functionName: "numeraire" },
    ],
    allowFailure: true,
  });

  return {
    owner: results[0].status === "success" ? (results[0].result as `0x${string}`) : ZERO_ADDRESS,
    creditor: results[1].status === "success" ? (results[1].result as `0x${string}`) : ZERO_ADDRESS,
    numeraire:
      results[2].status === "success" ? (results[2].result as `0x${string}`) : ZERO_ADDRESS,
  };
}

// The account's version when the lending pool no longer lends to it, else null.
export async function versionRefusedByPool(
  client: PublicClient,
  poolAddress: `0x${string}`,
  accountAddress: `0x${string}`,
): Promise<number | null> {
  const version = (await client.readContract({
    address: accountAddress,
    abi: accountAbi,
    functionName: "ACCOUNT_VERSION",
  })) as bigint;
  const valid = (await client.readContract({
    address: poolAddress,
    abi: poolAbi,
    functionName: "isValidVersion",
    args: [version],
  })) as boolean;
  return valid ? null : Number(version);
}

export function versionRefusedMessage(version: number): string {
  return `Error: The lending pool no longer lends to V${version} accounts. Upgrade the account to V5 to take on debt.`;
}
