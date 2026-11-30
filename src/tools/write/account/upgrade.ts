import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { CHAIN_ID_DESCRIPTION, type ChainId, type ChainConfig } from "../../../config/chains.js";
import { accountAbi } from "../../../abis/index.js";
import { getPublicClient } from "../../../clients/chain.js";
import { validateAddress, validateChainId } from "../../../utils/validation.js";
import { SimpleTransactionOutput } from "../../output-schemas.js";
import { readUpgradeRoute, upgradeStep } from "./metadata.js";

export function registerUpgradeTool(server: McpServer, chains: Record<ChainId, ChainConfig>) {
  server.registerTool(
    "write_account_upgrade",
    {
      annotations: {
        title: "Build Upgrade Account Transaction",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      outputSchema: SimpleTransactionOutput,
      description:
        "Build an unsigned transaction that upgrades an Arcadia account to its next account version via the Factory. Only the account owner can send it. Positions, collateral and debt stay as they are. write_account_borrow and write_account_add_liquidity include this upgrade automatically when the account needs it to take on debt.",
      inputSchema: z.object({
        account_address: z.string().describe("Arcadia account to upgrade"),
        chain_id: z.number().default(8453).describe(CHAIN_ID_DESCRIPTION),
      }),
    },
    async (params) => {
      try {
        const validChainId = validateChainId(params.chain_id);
        const validAccount = validateAddress(params.account_address, "account_address");
        const client = getPublicClient(validChainId, chains);
        const version = Number(
          await client.readContract({
            address: validAccount,
            abi: accountAbi,
            functionName: "ACCOUNT_VERSION",
          }),
        );
        const route = await readUpgradeRoute(client, version);
        if (!route) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: No upgrade is available for this V${version} account.`,
              },
            ],
            isError: true,
          };
        }

        const result = upgradeStep(validAccount, version, route, validChainId);
        return {
          content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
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
