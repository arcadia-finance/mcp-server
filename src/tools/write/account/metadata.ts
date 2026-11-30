import { encodeFunctionData, type PublicClient } from "viem";
import { accountAbi, factoryAbi, poolAbi } from "../../../abis/index.js";
import { upgradeRouteFor, type UpgradeRoute } from "../../../config/account-upgrades.js";
import { PROTOCOL } from "../../../config/addresses.js";
import { appendDataSuffix } from "../../../utils/attribution.js";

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

// The Factory's upgrade route for the account's version, or undefined when none exists.
export async function readUpgradeRoute(
  client: PublicClient,
  accountVersion: number,
): Promise<UpgradeRoute | undefined> {
  const versionRoot = (await client.readContract({
    address: PROTOCOL.factory as `0x${string}`,
    abi: factoryAbi,
    functionName: "versionRoot",
  })) as string;
  return upgradeRouteFor(versionRoot, accountVersion);
}

export type TransactionStep = {
  description: string;
  transaction: { to: string; data: string; value: string; chainId: number };
};

// The Factory call that upgrades the account along `route`.
export function upgradeStep(
  accountAddress: `0x${string}`,
  fromVersion: number,
  route: UpgradeRoute,
  chainId: number,
): TransactionStep {
  return {
    description: `Upgrade Arcadia account from V${fromVersion} to V${route.version}`,
    transaction: {
      to: PROTOCOL.factory,
      data: appendDataSuffix(
        encodeFunctionData({
          abi: factoryAbi,
          functionName: "upgradeAccountVersion",
          args: [accountAddress, BigInt(route.version), route.proofs],
        }),
      ),
      value: "0",
      chainId,
    },
  };
}

// The upgrade to sign before taking on debt, when the lending pool no longer lends to the account's version.
export async function upgradeStepIfRequired(
  client: PublicClient,
  chainId: number,
  poolAddress: `0x${string}`,
  accountAddress: `0x${string}`,
): Promise<{ version: number; step: TransactionStep } | null> {
  const refusedVersion = await versionRefusedByPool(client, poolAddress, accountAddress);
  if (refusedVersion === null) return null;
  const route = await readUpgradeRoute(client, refusedVersion);
  if (!route) {
    throw new Error(
      `The lending pool no longer lends to V${refusedVersion} accounts and no upgrade is available for this account.`,
    );
  }
  return {
    version: route.version,
    step: upgradeStep(accountAddress, refusedVersion, route, chainId),
  };
}

// Puts the upgrade before the action: `transaction` becomes the ordered `transactions` list.
export function upgradeFirst<T extends { description?: string; transaction: unknown }>(
  response: T,
  upgrade: TransactionStep,
): Omit<T, "transaction"> & { transactions: unknown[] } {
  const { transaction, ...rest } = response;
  return {
    ...rest,
    transactions: [upgrade, { description: response.description ?? "Action", transaction }],
  };
}
