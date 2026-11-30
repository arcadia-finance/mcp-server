import { z } from "zod";
import { encodeFunctionData, keccak256, concat, pad, toBytes, getAddress, slice } from "viem";
import type { McpServer } from "@modelcontextprotocol/server";
import { CHAIN_ID_DESCRIPTION, type ChainId, type ChainConfig } from "../../../config/chains.js";
import { factoryAbi } from "../../../abis/index.js";
import { PROTOCOL } from "../../../config/addresses.js";
import { getPublicClient } from "../../../clients/chain.js";
import { appendDataSuffix } from "../../../utils/attribution.js";
import { validateAddress, validateChainId } from "../../../utils/validation.js";
import { SimpleTransactionOutput } from "../../output-schemas.js";

// A margin request (3 or 5) is created as the newest margin version the Factory has registered.
const MARGIN_ACCOUNT_VERSIONS = new Set([3, 5]);
const ACCOUNT_V5 = 5n;

// Arcadia Proxy bytecode from CreateProxyLib.sol — used to compute CREATE2 addresses.
const PROXY_BYTECODE =
  "0x608060405260405161017c38038061017c8339810160408190526100229161008d565b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc80546001600160a01b0319166001600160a01b0383169081179091556040517fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a2506100ba565b5f6020828403121561009d575f80fd5b81516001600160a01b03811681146100b3575f80fd5b9392505050565b60b6806100c65f395ff3fe608060405236603c57603a7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc5b546001600160a01b03166063565b005b603a7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc602c565b365f80375f80365f845af43d5f803e808015607c573d5ff35b3d5ffdfea2646970667358221220eeb8a2fa918a2057b66e1d3fa3930647dc7a4e56c99898cd9e280beec9d9ba9f64736f6c63430008160033000000000000000000000000" as `0x${string}`;

export function computeAccountAddress(
  factoryAddress: `0x${string}`,
  userSalt: number,
  walletAddress: `0x${string}`,
  implementation: `0x${string}`,
): `0x${string}` {
  // Salt = keccak256(abi.encodePacked(uint32(userSalt), uint32(uint160(tx.origin))))
  // tx.origin = wallet address; take lowest 32 bits
  const walletLower32 = Number(BigInt(walletAddress) & 0xffffffffn);
  const saltBytes = concat([
    pad(toBytes(userSalt), { size: 4 }),
    pad(toBytes(walletLower32), { size: 4 }),
  ]);
  const salt = keccak256(saltBytes);

  // Bytecode = PROXY_BYTECODE ++ implementation (abi.encodePacked → 20 bytes for address)
  // PROXY_BYTECODE already ends with 12 zero bytes (left-padding for the constructor arg)
  const bytecode = concat([PROXY_BYTECODE, implementation]);
  const bytecodeHash = keccak256(bytecode);

  // CREATE2: keccak256(0xff ++ factory ++ salt ++ keccak256(bytecode))[12:]
  const raw = keccak256(
    concat([toBytes("0xff"), toBytes(factoryAddress), toBytes(salt), toBytes(bytecodeHash)]),
  );
  return getAddress(slice(raw, 12));
}

export function registerCreateTool(server: McpServer, chains: Record<ChainId, ChainConfig>) {
  server.registerTool(
    "write_account_create",
    {
      annotations: {
        title: "Build Create Account Transaction",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      outputSchema: SimpleTransactionOutput,
      description:
        "Build an unsigned transaction to create a new Arcadia account via the Factory contract. account_version: 4 → spot account (no borrowing, creditor is ignored, any ERC20 allowed). account_version: 3 or 5 with creditor → margin account (can borrow/leverage), created as V5 where the Factory has registered V5, else as V3. Without account_version: margin when a creditor is given, else spot. account_version: 0 → the Factory's latest version. Returns the predicted account address (deterministic via CREATE2).",
      inputSchema: z.object({
        salt: z.number().describe("Unique salt (uint32) for deterministic account address"),
        wallet_address: z
          .string()
          .describe(
            "Wallet address that will send the transaction (tx.origin, needed for address prediction)",
          ),
        account_version: z
          .number()
          .optional()
          .describe(
            "Account version: 4 = spot, 3 or 5 = margin (can borrow, created as the newest margin version on the chain), 0 = the Factory's latest version. 1/2 = legacy. Omitted: margin with a creditor, else spot.",
          ),
        creditor: z
          .string()
          .optional()
          .describe(
            "Lending pool address for a margin account (version 5). Ignored for spot accounts (version 4).",
          ),
        chain_id: z.number().default(8453).describe(CHAIN_ID_DESCRIPTION),
      }),
    },
    async (params) => {
      try {
        const validChainId = validateChainId(params.chain_id);
        const validWallet = validateAddress(params.wallet_address, "wallet_address");

        // The Factory's latest version (requires RPC): picks the margin version and resolves version 0.
        let latestVersion: bigint | undefined;
        try {
          latestVersion = (await getPublicClient(validChainId, chains).readContract({
            address: PROTOCOL.factory as `0x${string}`,
            abi: factoryAbi,
            functionName: "latestAccountVersion",
          })) as bigint;
        } catch {
          // RPC unavailable: the requested version is used as given.
        }

        // Omitted: a creditor asks for a margin account, no creditor for a spot account.
        const requested = params.account_version ?? (params.creditor ? 5 : 4);
        let version = BigInt(requested);
        if (MARGIN_ACCOUNT_VERSIONS.has(requested) && latestVersion !== undefined) {
          version = latestVersion >= ACCOUNT_V5 ? ACCOUNT_V5 : 3n;
        }

        const data = appendDataSuffix(
          encodeFunctionData({
            abi: factoryAbi,
            functionName: "createAccount",
            args: [
              params.salt,
              version,
              params.creditor
                ? validateAddress(params.creditor, "creditor")
                : ("0x0000000000000000000000000000000000000000" as `0x${string}`),
            ],
          }),
        );

        // Try to predict the account address via CREATE2 (requires RPC)
        let predictedAddress: string | undefined;
        try {
          const client = getPublicClient(validChainId, chains);
          const resolvedVersion = version === 0n ? latestVersion : version;
          if (resolvedVersion === undefined) throw new Error("latest account version unknown");
          const versionInfo = (await client.readContract({
            address: PROTOCOL.factory as `0x${string}`,
            abi: factoryAbi,
            functionName: "versionInformation",
            args: [resolvedVersion],
          })) as [string, string, string];
          predictedAddress = computeAccountAddress(
            PROTOCOL.factory as `0x${string}`,
            params.salt,
            validWallet,
            versionInfo[1] as `0x${string}`,
          );
        } catch {
          // RPC unavailable — skip address prediction
        }

        const result = {
          description: "Create a new Arcadia account",
          transaction: {
            to: PROTOCOL.factory,
            data,
            value: "0",
            chainId: validChainId,
          },
          ...(predictedAddress && { predicted_account_address: predictedAddress }),
        };
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(result, null, 2),
            },
          ],
          structuredContent: result,
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
          isError: true,
        };
      }
    },
  );
}
