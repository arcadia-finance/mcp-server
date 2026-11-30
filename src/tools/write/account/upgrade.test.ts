import { beforeEach, describe, it, expect, vi } from "vitest";
import { decodeFunctionData } from "viem";
import { factoryAbi } from "../../../abis/index.js";
import { PROTOCOL } from "../../../config/addresses.js";
import {
  createMockServer,
  createMockChains,
  parseToolResponse,
  TEST_ACCOUNT,
} from "../../../test-utils.js";
import { registerUpgradeTool } from "./upgrade.js";

const V5_ROOT = "0x7dd5b4673a37a2d8f9f3e7913339e73cc4c7e66fc05928c2f920b3b80aec6c73";
const chain = { version: 3n };

vi.mock("../../../clients/chain.js", () => ({
  getPublicClient: vi.fn(() => ({
    readContract: vi.fn(async ({ functionName }: { functionName: string }) =>
      functionName === "ACCOUNT_VERSION" ? chain.version : V5_ROOT,
    ),
  })),
}));

function setup() {
  const mock = createMockServer();
  registerUpgradeTool(mock.server, createMockChains());
  return mock.getHandler("write_account_upgrade");
}

describe("write_account_upgrade", () => {
  beforeEach(() => {
    chain.version = 3n;
  });

  it("builds the Factory upgrade along the route for the account's version", async () => {
    const result = await setup()({ account_address: TEST_ACCOUNT, chain_id: 8453 });

    const { description, transaction } = parseToolResponse(result);
    expect(description).toBe("Upgrade Arcadia account from V3 to V5");
    expect(transaction.to).toBe(PROTOCOL.factory);
    const decoded = decodeFunctionData({ abi: factoryAbi, data: transaction.data });
    expect(decoded.functionName).toBe("upgradeAccountVersion");
    expect(decoded.args[0].toLowerCase()).toBe(TEST_ACCOUNT.toLowerCase());
    expect(decoded.args[1]).toBe(5n);
    expect(decoded.args[2]).toEqual([
      "0xc8f5f83e4980b2f7866782c2384a4856c62a46363a498db0b7514bc56763a6e9",
    ]);
  });

  it("refuses a version without an upgrade route", async () => {
    chain.version = 5n;
    const result = await setup()({ account_address: TEST_ACCOUNT, chain_id: 8453 });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Error: No upgrade is available for this V5 account.");
  });
});
