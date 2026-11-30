import { describe, it, expect, vi, beforeEach } from "vitest";
import { decodeFunctionData } from "viem";
import { factoryAbi, poolAbi } from "../../../abis/index.js";
import type { ArcadiaApiClient } from "../../../clients/api.js";
import {
  createMockServer,
  createMockChains,
  createMockApi,
  parseToolResponse,
  TEST_ACCOUNT,
  TEST_SPOT_ACCOUNT,
  TEST_ADDRESS,
  TEST_POOL,
} from "../../../test-utils.js";
import { registerBorrowTool } from "./borrow.js";

const chain = vi.hoisted(() => ({ version: 5n, poolLends: true }));

vi.mock("../../../clients/chain.js", () => ({
  getPublicClient: vi.fn(() => ({
    readContract: vi.fn(async ({ functionName }: { functionName: string }) =>
      functionName === "ACCOUNT_VERSION"
        ? chain.version
        : functionName === "versionRoot"
          ? "0x7dd5b4673a37a2d8f9f3e7913339e73cc4c7e66fc05928c2f920b3b80aec6c73"
          : chain.poolLends,
    ),
  })),
}));

beforeEach(() => {
  chain.version = 5n;
  chain.poolLends = true;
});

function setup() {
  const mock = createMockServer();
  const api = createMockApi();
  registerBorrowTool(mock.server, createMockChains(), api as unknown as ArcadiaApiClient);
  return mock.getHandler("write_account_borrow");
}

describe("write_account_borrow", () => {
  it("encodes borrow(amount, account, to, referrer) correctly", async () => {
    const handler = setup();
    const result = await handler({
      pool_address: TEST_POOL,
      account_address: TEST_ACCOUNT,
      amount: "1000000000000000000",
      to: TEST_ADDRESS,
      chain_id: 8453,
    });

    const { transaction } = parseToolResponse(result);
    const decoded = decodeFunctionData({ abi: poolAbi, data: transaction.data });

    expect(decoded.functionName).toBe("borrow");
    expect(decoded.args[0]).toBe(1000000000000000000n);
    expect(decoded.args[1].toLowerCase()).toBe(TEST_ACCOUNT.toLowerCase());
    expect(decoded.args[2].toLowerCase()).toBe(TEST_ADDRESS.toLowerCase());
  });

  it("hardcodes referrer as 0x000000", async () => {
    const handler = setup();
    const result = await handler({
      pool_address: TEST_POOL,
      account_address: TEST_ACCOUNT,
      amount: "100",
      to: TEST_ADDRESS,
      chain_id: 8453,
    });

    const { transaction } = parseToolResponse(result);
    const decoded = decodeFunctionData({ abi: poolAbi, data: transaction.data });

    expect(decoded.args[3]).toBe("0x000000");
  });

  it("converts amount string to BigInt", async () => {
    const handler = setup();
    const result = await handler({
      pool_address: TEST_POOL,
      account_address: TEST_ACCOUNT,
      amount: "999999999999999999999",
      to: TEST_ADDRESS,
      chain_id: 8453,
    });

    const { transaction } = parseToolResponse(result);
    const decoded = decodeFunctionData({ abi: poolAbi, data: transaction.data });

    expect(decoded.args[0]).toBe(999999999999999999999n);
  });

  it("returns tx 'to' as the pool address", async () => {
    const handler = setup();
    const result = await handler({
      pool_address: TEST_POOL,
      account_address: TEST_ACCOUNT,
      amount: "100",
      to: TEST_ADDRESS,
      chain_id: 8453,
    });

    const { transaction } = parseToolResponse(result);
    expect(transaction.to).toBe(TEST_POOL);
  });

  it("rejects borrow for spot accounts (no creditor)", async () => {
    const handler = setup();
    const result = await handler({
      pool_address: TEST_POOL,
      account_address: TEST_SPOT_ACCOUNT,
      amount: "100",
      to: TEST_ADDRESS,
      chain_id: 8453,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("no creditor");
  });

  it("upgrades the account first when the pool no longer lends to its version", async () => {
    chain.version = 3n;
    chain.poolLends = false;
    const handler = setup();
    const result = await handler({
      pool_address: TEST_POOL,
      account_address: TEST_ACCOUNT,
      amount: "100",
      to: TEST_ADDRESS,
      chain_id: 8453,
    });

    const { transactions, transaction } = parseToolResponse(result);
    expect(transaction).toBeUndefined();
    expect(transactions.map((t: { description: string }) => t.description)).toEqual([
      "Upgrade Arcadia account from V3 to V5",
      "Borrow from Arcadia lending pool",
    ]);
    const upgrade = decodeFunctionData({ abi: factoryAbi, data: transactions[0].transaction.data });
    expect(upgrade.functionName).toBe("upgradeAccountVersion");
    expect(upgrade.args[1]).toBe(5n);
    expect(upgrade.args[2]).toEqual([
      "0xc8f5f83e4980b2f7866782c2384a4856c62a46363a498db0b7514bc56763a6e9",
    ]);
    const borrow = decodeFunctionData({ abi: poolAbi, data: transactions[1].transaction.data });
    expect(borrow.functionName).toBe("borrow");
    expect(transactions[1].transaction.to.toLowerCase()).toBe(TEST_POOL.toLowerCase());
  });
});
